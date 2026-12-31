/** What the browser posts when it submits a form by itself, read with the schema and the check of that form. */
import { Array as Arr, Equal, Match, Predicate, Result, Schema, type SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import type { ValidationIssue } from "../check.ts"
import { type DateParts, readDate, writeDate } from "../date.ts"
import type { ServerError } from "../messages.ts"
import type { FieldMeta } from "../meta.ts"
import { parseNumber } from "../number.ts"
import { optionsFor } from "../options.ts"
import { around, child, get, has, segments, set } from "../path.ts"
import { parseTime } from "../time.ts"
import { wholeIssue } from "./all.ts"
import { type Filled, isKept, type KeptRows } from "./blank.ts"
import { holds, writeBranch } from "./branch.ts"
import { wholeDays } from "./days.ts"
import { start, write } from "./draft.ts"
import { HalfDate, HalfNumber, HalfTime } from "./half.ts"
import { leafOf, metaOf } from "./meta.ts"
import { madeUpIn } from "./missing.ts"
import type { Rules } from "./model.ts"
import { fieldsOf, type Kind, kindOf, placesAt, rowIn, tagsOf } from "./read.ts"
import { hidesAny } from "./secrets.ts"
import { choose, tagging } from "./unions.ts"

/**
 * The form as it was sent, for drawing it again: pass it to `Form` as `from`. The passwords and files of the post come
 * back empty: people give those again.
 */
export interface Posted {
  readonly draft: unknown
  /** What the page was drawn with. */
  readonly baseline: unknown
  readonly errors: ReadonlyArray<ValidationIssue>
  /**
   * Errors found after `read`, such as those of the `Rejected` your service fails with:
   * `{ ...posted.state, rejected: error.errors }`.
   */
  readonly rejected?: ReadonlyArray<ServerError> | undefined
  /** The rows in the value, by list, when some were left out: `rejected` counts only those. The page has them all. */
  readonly kept?: KeptRows | undefined
}

export type Read<T> =
  | { readonly ok: true; readonly value: T; readonly state: Posted }
  | { readonly ok: false; readonly state: Posted }

/** A `FormData` or a `URLSearchParams`. */
export type PostedEntries = Iterable<readonly [name: string, value: string | File]>

/** What it asks the form that was posted. */
export interface Asked extends Pick<Rules, "ast" | "check"> {
  readonly open?: <V>(initial: V) => V
  readonly filled?: (draft: unknown) => Filled
}

/** The values sent under one name, and under the names that continue it after a dot. */
interface Sent {
  readonly values: Array<string | File>
  readonly inside: Map<string, Sent>
}

// Typed paths stop at six. Past this nobody drew the field, and a recursive schema would follow the name to its end.
const deepest = 32

const nothing = (): Sent => ({ values: [], inside: new Map() })

// A map, so that no name, such as `__proto__`, means anything here.
const sentIn = (entries: PostedEntries): Sent => {
  const root = nothing()
  for (const [name, value] of entries) {
    const keys = segments(name)
    if (keys.length === 0 || keys.length > deepest || keys.includes("")) continue
    const at = keys.reduce((around, key) => {
      const found = around.inside.get(key) ?? nothing()
      around.inside.set(key, found)
      return found
    }, root)
    at.values.push(value)
  }
  return root
}

/** A part of the schema. `leaf` is there when one input edits all of it. */
interface Place {
  readonly ast: AST.AST
  readonly kind: Kind
  readonly leaf: FieldMeta | undefined
}

const placeOf = memoize((ast: AST.AST): Place => ({ ast, kind: kindOf(ast), leaf: metaOf(ast) }))

const withOptions = (place: Place, options: ReadonlyArray<AST.LiteralValue>): Place =>
  place.leaf?.type === "select" ? { ...place, leaf: { ...place.leaf, options: [...new Set(options)] } } : place

const tagIn = memoize(({ kind: { structs } }: Place): { readonly tag: Place | undefined } => {
  const [tag] = structs.flatMap((struct) => fieldsOf(struct).get("_tag") ?? [])
  return { tag: tag && withOptions(placeOf(tag), structs.flatMap(tagsOf)) }
})

/** The field `key` of a part that holds `held`. A field of several branches offers what each of them does. */
const placeIn = (place: Place, key: string, held: unknown): Place | undefined => {
  if (key === "_tag" && place.kind.isUnion) return tagIn(place).tag
  const all = placesAt(place.ast, key, held).map(placeOf)
  const [first] = all
  if (first === undefined || all.length === 1) return first
  const options = all.map(({ leaf }) => leaf?.type === "select" ? leaf.options : undefined)
  return options.every((each) => each !== undefined) ? withOptions(first, options.flat()) : first
}

const rowOf = ({ kind: { list } }: Place): FieldMeta | undefined => {
  const [row] = list?.rest ?? []
  return row && placeOf(row).leaf
}

/** What a union takes that isn't one of its structs, such as a text. */
const otherOf = ({ ast, kind }: Place): FieldMeta | undefined =>
  kind.isUnion && kind.leaves.length > 0 ? leafOf(ast) : undefined

const writeIn = ({ ast }: Place, value: unknown, key: string, next: unknown): unknown =>
  key === "_tag" ? writeBranch(ast, value, key, next) : write(ast, value, key, next, choose)

const emptyOf = (place: Place) => writeIn(place, undefined, "", undefined)

const isFile = (value: unknown): value is File => value instanceof Blob

/** What the browser sends for a file nobody chose. */
const isNoFile = (file: File) => file.size === 0 && file.name === ""

const isEmpty = (value: unknown) => value === undefined || value === null || value === "" || Equal.equals(value, [])

// Memoized: every field of a branch asks for its tag, and a post may repeat it thousands of times.
const lastText = memoize((sent: Sent) => ({ text: sent.values.findLast(Predicate.isString) }))

/** With a name sent twice the last value counts: a group of radios says an empty one, then the one chosen. */
const textOf = (sent: Sent | undefined): string | undefined => sent && lastText(sent).text

// The browser sends the lines of a textarea with `\r\n`, and gives them to the page with `\n`.
const lines = (text: string) => text.replaceAll("\r\n", "\n")

/** The option with that key. Text that is no option stays, for the schema to refuse. */
const chosenIn = (options: ReadonlyArray<unknown>, text: string): unknown =>
  optionsFor(options, undefined, undefined, undefined)?.find(({ key }) => key === text)?.value
  ?? (text === "" ? undefined : text)

const fromText = (leaf: FieldMeta, text: string): unknown => {
  // First, since an option may be a space.
  if (leaf.type === "select") return chosenIn(leaf.options, text)
  if (text.trim() === "" && leaf.type !== "string") return undefined
  return Match.value(leaf.type).pipe(
    Match.when("number", () => parseNumber(text) ?? HalfNumber.make({ text })),
    // `on` is what a checkbox without a value sends.
    Match.when("boolean", () => text === "true" || text === "on" ? true : text === "false" ? false : text),
    Match.when("string", () => text === "" ? undefined : lines(text)),
    Match.orElse(() => text)
  )
}

/** Whether the post has `name` itself inside the field, and not just one that starts like it. */
const says = ({ inside }: Sent, name: string) => (inside.get(name)?.values.length ?? 0) > 0

const dateParts = ["day", "month", "year"] as const

const isDateSent = (leaf: FieldMeta, sent: Sent) =>
  (leaf.type === "date" || leaf.type === "string") && dateParts.some((part) => says(sent, part))

const datePart = (sent: Sent, part: keyof DateParts) => textOf(sent.inside.get(part)) ?? ""

/** `undefined` for an emptied field. One sent as it was drawn keeps what it holds, such as the time after a date. */
const readLeaf = (leaf: FieldMeta, held: unknown, sent: Sent): unknown => {
  if (isDateSent(leaf, sent)) {
    const parts = { day: datePart(sent, "day"), month: datePart(sent, "month"), year: datePart(sent, "year") }
    if (Object.values(parts).every((part) => part.trim() === "")) return undefined
    if (Predicate.isString(held) && Equal.equals(readDate(held), parts)) return held
    return writeDate(parts) ?? HalfDate.make({ parts })
  }
  const value = sent.values.at(-1)
  if (value === undefined) return leaf.type === "boolean" && says(sent, "box") ? false : held
  if (Predicate.isString(value)) {
    // The key of an option may read like the value of another one.
    if (leaf.type !== "select" && Predicate.isString(held) && lines(held) === lines(value)) return held
    if (leaf.type !== "string" || !says(sent, "time")) return fromText(leaf, value)
    return value.trim() === "" ? undefined : parseTime(value) ?? HalfTime.make({ text: value })
  }
  if (leaf.type !== "unknown") return held
  return isNoFile(value) ? undefined : value
}

/** Several values under the name of a list: ticked boxes, or files. */
const readItems = (item: FieldMeta, held: unknown, values: ReadonlyArray<string | File>): unknown => {
  const items = values.flatMap((value) => {
    if (isFile(value)) return item.type === "unknown" && !isNoFile(value) ? [value] : []
    return fromText(item, value) ?? []
  })
  const chosen = new Set(items)
  // The boxes come in the order of the options: the same ones ticked are no edit.
  const before = new Set<unknown>(Array.isArray(held) ? held : [])
  if (before.size === chosen.size && items.every((item) => before.has(item))) return held
  return items.length === 0 ? undefined : [...chosen]
}

/** The field `key` of a part, without the rows after the next one: nobody drew those. */
const fieldAt = (place: Place, held: unknown, key: string): Place | undefined => {
  const { list } = place.kind
  const isFar = list !== undefined
    && Number(key) > Math.max(Array.isArray(held) ? held.length : 0, list.elements.length)
  return isFar ? undefined : placeIn(place, key, held)
}

/** Whether the page drew a part, which holds `held`: the post has its name, also with nothing in it. */
const isAnswered = (place: Place, held: unknown, sent: Sent): boolean => {
  const { leaf } = place
  const { inside, values } = sent
  if (leaf !== undefined) {
    return values.length > 0 || isDateSent(leaf, sent) || (leaf.type === "boolean" && says(sent, "box"))
  }
  if (values.length > 0 && (rowOf(place) ?? otherOf(place)) !== undefined) return true
  return [...inside].some(([key, found]) => {
    const field = fieldAt(place, held, key)
    return field !== undefined && isAnswered(field, get(held, key), found)
  })
}

/** Whether people wrote or chose something in a part, or in a field inside it. */
const hasContent = (place: Place, sent: Sent): boolean => {
  if (sent.values.some((value) => isFile(value) ? !isNoFile(value) : value !== "")) return true
  if (place.leaf !== undefined) {
    return isDateSent(place.leaf, sent) && dateParts.some((part) => datePart(sent, part) !== "")
  }
  return [...sent.inside].some(([key, found]) => {
    const field = fieldAt(place, undefined, key)
    return field !== undefined && hasContent(field, found)
  })
}

/** Writes a field already read. `write` would give the fields people emptied inside it their defaults back. */
const put = (place: Place, value: unknown, key: string, after: unknown): unknown =>
  Predicate.isObjectOrArray(after) && placeIn(place, key, value)?.leaf === undefined
    ? set(value, key, after)
    : writeIn(place, value, key, after)

const readRows = (list: AST.Arrays, held: unknown, sent: Sent): unknown => {
  const before: ReadonlyArray<unknown> = Array.isArray(held) ? held : []
  const known = Math.max(before.length, list.elements.length)
  const drawn = (index: number) => {
    const row = rowIn(list, index)
    const found = sent.inside.get(String(index))
    if (row === undefined || found === undefined) return undefined
    return isAnswered(placeOf(row), before[index], found) ? { row: placeOf(row), found } : undefined
  }
  // A row is new only right after the last one, so the number in a name never makes a list longer than the post.
  const next = Array.from({ length: sent.inside.size }, (_, step) => known + step)
  const added = Arr.takeWhile(next, (index) => drawn(index) !== undefined)
  const changes = Array.from({ length: known + added.length }, (_, index) => {
    const at = drawn(index)
    if (at === undefined) return []
    const isThere = Object.hasOwn(before, index)
    const first = isThere ? before[index] : start(at.row.ast)
    const read = readPart(at.row, first, at.found)
    const value = read === undefined ? emptyOf(at.row) : read
    return isThere && Object.is(value, first) ? [] : [[index, value] as const]
  }).flat()
  // `with` or a spread would fill in the required rows nobody has drawn.
  return changes.length === 0 ? held : Object.assign(before.slice(), Object.fromEntries(changes))
}

const isNothing = ({ leaf }: Place, value: unknown) => isEmpty(value) && !(leaf?.type === "select" && value === "")

const readField = (place: Place, value: unknown, key: string, found: Sent): unknown => {
  const field = placeIn(place, key, value)
  const before = get(value, key)
  if (field === undefined || !isAnswered(field, before, found)) return value
  const after = readPart(field, before, found)
  if (Object.is(after, before) || (after === undefined && isNothing(field, before))) return value
  return put(place, value, key, after)
}

/** The branch the page had drawn, when people chose another one: the fields in the post are of that one. */
const leftBranch = (tag: Sent | undefined): string | undefined => {
  const drawn = textOf(tag?.inside.get("drawn"))
  return drawn === "" || drawn === textOf(tag) ? undefined : drawn
}

const readFields = (place: Place, held: unknown, sent: Sent): unknown => {
  const tag = place.kind.isUnion ? sent.inside.get("_tag") : undefined
  // Which fields a union has depends on its tag.
  const left = leftBranch(tag)
  const first = left === undefined ? tag : { values: [left], inside: new Map<string, Sent>() }
  const chosen = first === undefined ? held : readField(place, Predicate.isObject(held) ? held : {}, "_tag", first)
  const isThere = Predicate.isObject(held) || get(chosen, "_tag") !== undefined
  const fields = [...sent.inside].filter(([, found]) => found !== tag)
  const readAll = (from: unknown) => fields.reduce((value, [key, found]) => readField(place, value, key, found), from)
  // Changing branch last keeps only the fields that fit the new one, as on the page.
  if (left !== undefined && tag !== undefined) return readField(place, readAll(chosen), "_tag", tag)
  if (isThere) return readAll(chosen)
  // Nothing was here, and a page that draws its fields still sends them blank: only an answer makes it.
  const isGiven = ([key, found]: readonly [string, Sent]) => {
    const field = placeIn(place, key, undefined)
    return field !== undefined && hasContent(field, found)
  }
  return fields.some(isGiven) ? readAll(start(place.ast, {})) : held
}

const readPart = (place: Place, held: unknown, sent: Sent): unknown => {
  const { kind, leaf } = place
  if (leaf !== undefined) return readLeaf(leaf, held, sent)
  if (kind.list !== undefined) {
    const row = rowOf(place)
    return row !== undefined && sent.values.length > 0
      ? readItems(row, held, sent.values)
      : readRows(kind.list, held, sent)
  }
  if (kind.isUnion) {
    const other = otherOf(place)
    if (other !== undefined && sent.values.length > 0) return readLeaf(other, held, sent)
    if (textOf(sent.inside.get("_tag")) === "" && (kind.nothing.length > 0 || kind.optional)) return undefined
  }
  return readFields(place, held, sent)
}

interface Kept {
  readonly value: unknown
  /** The secrets and the files people sent, which they have to give again. */
  readonly gone: ReadonlyArray<string>
}

/** `unknown` is what no built-in input draws, such as a file or a `bigint`: only its schema says if text is one. */
const takesText = (leaf: FieldMeta, value: unknown) =>
  !Predicate.isString(value) || Schema.is(Schema.toEncoded(Schema.make(leaf.ast)))(value)

/** Whether an input can draw it, as what people wrote or as what it holds. */
const fits = (leaf: FieldMeta, value: unknown): boolean => {
  if (leaf.type === "unknown") return takesText(leaf, value)
  if (leaf.type === "select") return leaf.options.some((option) => option === value)
  if (leaf.type === "date" && leaf.encoded === "Date" && Predicate.isString(value)) return false
  return holds(leaf.ast, value, "", () => true)
}

/** What may go back to the page. A secret is one for the schema, or one drawn in a password input. */
const sendable = (place: Place | undefined, value: unknown, path: string, sent: Sent | undefined): Kept => {
  if (isEmpty(value)) return { value, gone: [] }
  const leaf = place?.leaf
  const hasFile = isFile(value) || (Array.isArray(value) && value.some(isFile))
  const isSecret = (sent !== undefined && says(sent, "secret")) || (place !== undefined && hidesAny(place.ast))
  if (hasFile || (leaf !== undefined && isSecret)) {
    const isGiven = place !== undefined && sent !== undefined && isAnswered(place, value, sent)
    return { value: undefined, gone: isGiven ? [path] : [] }
  }
  // The page reads the draft with the types of the schema, and anyone can post `oops` for a date.
  if (leaf !== undefined && !fits(leaf, value)) {
    return { value: undefined, gone: [] }
  }
  if (place === undefined || leaf !== undefined || !Predicate.isObjectOrArray(value)) return { value, gone: [] }
  const visit = (key: string, held: unknown) => {
    const field = placeIn(place, key, value)
    // Sent from a branch people left: nothing here says whether it is a secret.
    if (field === undefined && sent?.inside.has(key) === true) return { field, value: undefined, gone: [] }
    return { field, ...sendable(field, held, child(path, key), sent?.inside.get(key)) }
  }
  if (Array.isArray(value)) {
    const rows = Array.from(value, (held: unknown, index) => {
      const { field, gone, value } = visit(String(index), held)
      const isTaken = field !== undefined && value === undefined && held !== undefined
      return { gone, value: isTaken ? emptyOf(field) : value }
    })
    return { value: rows.map(({ value }) => value), gone: rows.flatMap(({ gone }) => gone) }
  }
  return Object.entries(value).reduce((kept: Kept, [key, held]) => {
    const next = visit(key, held)
    if (Object.is(next.value, held)) return kept
    return { value: put(place, kept.value, key, next.value), gone: [...kept.gone, ...next.gone] }
  }, { value, gone: [] })
}

/** Without the text typed, which some of our errors carry for their message. The params of a schema are its own. */
const withoutText = (issue: ValidationIssue): ValidationIssue =>
  !("message" in issue) && issue.params !== undefined && "actualValue" in issue.params
    ? { ...issue, params: { ...issue.params, actualValue: "<redacted>" } }
    : issue

/** Whether a field always sends something once drawn. A list of rows without rows doesn't. */
const isAlwaysSent = (ast: AST.AST) => {
  const place = placeOf(ast)
  const row = rowOf(place)
  return place.kind.list === undefined || row?.type === "select" || row?.type === "boolean"
}

/** Every error of a draft, on the paths of the page. */
export const errorsOf = <T>({ ast, check }: Rules & { readonly check: Rules["check"] }, draft: unknown) =>
  // SAFETY: the check of a form gives what its schema makes.
  Result.mapError(
    tagging(ast, check)(draft) as Result.Result<T, Result.Result.Failure<ReturnType<Rules["check"]>>>,
    (all): ReadonlyArray<ValidationIssue> => all.map((found) => wholeIssue(found, ast, draft))
  )

export const readPost = (form: Asked, entries: PostedEntries, given: unknown): Read<unknown> => {
  const root = placeOf(form.ast)
  const sent = sentIn(entries)
  const sentAt = (path: string) => segments(path).reduce((at: Sent | undefined, key) => at?.inside.get(key), sent)
  const initial = form.open?.(given) ?? given
  const first = wholeDays(root.ast, start(root.ast, initial))
  const read = readPart(root, first, sent)
  const draft = wholeDays(root.ast, read === undefined ? emptyOf(root) : read)
  const placeAt = (path: string) =>
    segments(path).reduce<{ readonly place: Place | undefined; readonly held: unknown }>(
      ({ held, place }, key) => ({ place: place && placeIn(place, key, held), held: get(held, key) }),
      { place: root, held: draft }
    )
  /** Whether `path` is in a union that was on another branch when the page was drawn. */
  const isNew = (path: string) =>
    around(path).some((outer) =>
      leftBranch(sentAt(child(outer, "_tag"))) !== undefined && placeAt(outer).place?.kind.isUnion === true
    )
  const isDrawn = (path: string) => {
    if (isNew(path)) return false
    const { held, place } = placeAt(path)
    const found = sentAt(path)
    if (place !== undefined && found !== undefined && isAnswered(place, held, found)) return true
    // A group of boxes sends its items under its own name.
    const list = segments(path).slice(0, -1).join(".")
    return placeAt(list).place?.kind.list !== undefined && (sentAt(list)?.values.length ?? 0) > 0
  }
  const rows = form.filled?.(draft).kept ?? new Map()
  // Every built-in control sends its name, also when it is empty: without it nobody saw the field.
  const unseen = madeUpIn(root.ast, draft, (_, ast) => isAlwaysSent(ast))
    // A blank `initial` holds on purpose says nothing about the same name in another branch.
    .filter((path) => isKept(rows, path) && !isDrawn(path) && (isNew(path) || !has(initial, path)))
  const result = errorsOf(form, draft)
  const failed = Result.isFailure(result) ? result.failure : []
  const failedAt = new Set(failed.map(({ path }) => path))
  const found: ReadonlyArray<ValidationIssue> = [
    ...failed,
    ...unseen.filter((path) => !failedAt.has(path)).map((path) => ({ path, key: "validation.empty" }) as const)
  ]
  const kept = sendable(root, draft, "", sent)
  const wrong = new Set(found.flatMap(({ path }) => around(path)))
  const again = kept.gone
    .filter((path) => !wrong.has(path) && isKept(rows, path))
    .map((path) => ({ path, key: "validation.again" }) as const)
  const errors = [...found, ...again].map((issue) => {
    const at = sentAt(issue.path)
    return at !== undefined && says(at, "secret") ? withoutText(issue) : issue
  })
  const state: Posted = { draft: kept.value, baseline: sendable(root, first, "", sent).value, errors }
  return Result.isSuccess(result) && unseen.length === 0
    ? { ok: true, value: result.success, state: rows.size === 0 ? state : { ...state, kept: rows } }
    : { ok: false, state }
}
