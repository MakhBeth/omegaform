import { Array as Arr, Equal, Match, Predicate, Result, Schema } from "effect"
import { memoize } from "effect/Function"
import { issuesFor, type ValidationIssue } from "./check.ts"
import { type DateParts, pendingDate, pendingTime, readDate, writeDate } from "./date.ts"
import { fits, initDraft, pendingNumber, write } from "./draft.ts"
import type { ServerError } from "./messages.ts"
import {
  type ArrayNode,
  describe,
  type FieldMeta,
  hidesSecret,
  isLeaf,
  lookup,
  type Node,
  type UnionNode
} from "./meta.ts"
import { parseNumber } from "./number.ts"
import { listed, optionsFor } from "./options.ts"
import { around, child, get, segments, set } from "./path.ts"
import type { Session } from "./session.ts"
import type { Initial } from "./shape.ts"
import { indexPath, init, replace, submit, unfilled } from "./state.ts"
import { parseTime } from "./time.ts"
import { errorsOnPage, isKept, type KeptRows, type UnfilledRows, withoutUnfilled } from "./unfilled.ts"

/**
 * The form as it was sent, for drawing it again: pass it to `Form` as `from`. The passwords and files of the post come
 * back empty: people give those again.
 */
export interface Posted {
  readonly session: Session<ValidationIssue>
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
const chosenIn = (leaf: FieldMeta, text: string): unknown =>
  optionsFor(listed(leaf), undefined, undefined, undefined)?.find(({ key }) => key === text)?.value ?? (text === "" ? undefined : text)

const fromText = (leaf: FieldMeta, text: string): unknown => {
  // First, since an option may be a space.
  if (leaf.type === "select") return chosenIn(leaf, text)
  if (text.trim() === "" && leaf.type !== "string") return undefined
  return Match.value(leaf.type).pipe(
    Match.when("number", () => parseNumber(text) ?? pendingNumber(text)),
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
    return writeDate(parts) ?? pendingDate(parts)
  }
  const value = sent.values.at(-1)
  if (value === undefined) return leaf.type === "boolean" && says(sent, "box") ? false : held
  if (Predicate.isString(value)) {
    // The key of an option may read like the value of another one.
    if (leaf.type !== "select" && Predicate.isString(held) && lines(held) === lines(value)) return held
    if (leaf.type !== "string" || !says(sent, "time")) return fromText(leaf, value)
    return value.trim() === "" ? undefined : parseTime(value) ?? pendingTime(value)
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

/** The field `key` of `node`, without the rows after the next one: nobody drew those. */
const fieldAt = (node: Node, held: unknown, key: string): Node | undefined => {
  const isFar = node.type === "array"
    && Number(key) > Math.max(Array.isArray(held) ? held.length : 0, node.elements.length)
  return isFar ? undefined : lookup(node, key, held)
}

/** Whether the page drew `node`, which holds `held`: the post has its name, also with nothing in it. */
const isAnswered = (node: Node, held: unknown, sent: Sent): boolean => {
  const { inside, values } = sent
  if (isLeaf(node)) {
    return values.length > 0 || isDateSent(node, sent) || (node.type === "boolean" && says(sent, "box"))
  }
  if (values.length > 0 && ((node.type === "array" && isLeaf(node.rest)) || (node.type === "union" && isLeaf(node.leaf)))) {
    return true
  }
  return [...inside].some(([key, found]) => {
    const field = fieldAt(node, held, key)
    return field !== undefined && isAnswered(field, get(held, key), found)
  })
}

/** Whether people wrote or chose something in `node`, or in a field inside it. */
const hasContent = (node: Node, sent: Sent): boolean => {
  if (sent.values.some((value) => isFile(value) ? !isNoFile(value) : value !== "")) return true
  if (isLeaf(node)) return isDateSent(node, sent) && dateParts.some((part) => datePart(sent, part) !== "")
  return [...sent.inside].some(([key, found]) => {
    const field = fieldAt(node, undefined, key)
    return field !== undefined && hasContent(field, found)
  })
}

/** Writes a field already read. `write` would give the fields people emptied inside it their defaults back. */
const put = (node: Node, value: unknown, key: string, after: unknown): unknown =>
  Predicate.isObjectOrArray(after) && !isLeaf(lookup(node, key, value))
    ? set(value, key, after)
    : write(node, value, key, after)

const readRows = (list: ArrayNode, held: unknown, sent: Sent): unknown => {
  const before: ReadonlyArray<unknown> = Array.isArray(held) ? held : []
  const known = Math.max(before.length, list.elements.length)
  const drawn = (index: number) => {
    const row = list.elements[index] ?? list.rest
    const found = sent.inside.get(String(index))
    if (row === undefined || found === undefined) return undefined
    return isAnswered(row, before[index], found) ? { row, found } : undefined
  }
  // A row is new only right after the last one, so the number in a name never makes a list longer than the post.
  const next = Array.from({ length: sent.inside.size }, (_, step) => known + step)
  const added = Arr.takeWhile(next, (index) => drawn(index) !== undefined)
  const changes = Array.from({ length: known + added.length }, (_, index) => {
    const at = drawn(index)
    if (at === undefined) return []
    const isThere = Object.hasOwn(before, index)
    const start = isThere ? before[index] : initDraft(at.row)
    const read = readNode(at.row, start, at.found)
    const value = read === undefined ? write(at.row, undefined, "", undefined) : read
    return isThere && Object.is(value, start) ? [] : [[index, value] as const]
  }).flat()
  // `with` or a spread would fill in the required rows nobody has drawn.
  return changes.length === 0 ? held : Object.assign(before.slice(), Object.fromEntries(changes))
}

const isNothing = (field: Node, value: unknown) => isEmpty(value) && !(field.type === "select" && value === "")

const readField = (node: Node, value: unknown, key: string, found: Sent): unknown => {
  const field = lookup(node, key, value)
  const before = get(value, key)
  if (field === undefined || !isAnswered(field, before, found)) return value
  const after = readNode(field, before, found)
  if (Object.is(after, before) || (after === undefined && isNothing(field, before))) return value
  return put(node, value, key, after)
}

/** The branch the page had drawn, when people chose another one: the fields in the post are of that one. */
const leftBranch = (tag: Sent | undefined): string | undefined => {
  const drawn = textOf(tag?.inside.get("drawn"))
  return drawn === "" || drawn === textOf(tag) ? undefined : drawn
}

const readFields = (node: Node, held: unknown, sent: Sent): unknown => {
  const tag = node.type === "union" ? sent.inside.get("_tag") : undefined
  // Which fields a union has depends on its tag.
  const left = leftBranch(tag)
  const first = left === undefined ? tag : { values: [left], inside: new Map<string, Sent>() }
  const chosen = first === undefined ? held : readField(node, Predicate.isObject(held) ? held : {}, "_tag", first)
  const isThere = Predicate.isObject(held) || get(chosen, "_tag") !== undefined
  const fields = [...sent.inside].filter(([, found]) => found !== tag)
  const readAll = (start: unknown) => fields.reduce((value, [key, found]) => readField(node, value, key, found), start)
  // Changing branch last keeps only the fields that fit the new one, as on the page.
  if (left !== undefined && tag !== undefined) return readField(node, readAll(chosen), "_tag", tag)
  if (isThere) return readAll(chosen)
  // Nothing was here, and a page that draws its fields still sends them blank: only an answer makes it.
  const isGiven = ([key, found]: readonly [string, Sent]) => {
    const field = lookup(node, key)
    return field !== undefined && hasContent(field, found)
  }
  return fields.some(isGiven) ? readAll(initDraft(node, {})) : held
}

const canBeEmpty = (union: UnionNode) => union.nullable !== false || union.optionalKey

const readNode = (node: Node, held: unknown, sent: Sent): unknown => {
  if (isLeaf(node)) return readLeaf(node, held, sent)
  if (node.type === "array") {
    const { rest } = node
    return isLeaf(rest) && sent.values.length > 0 ? readItems(rest, held, sent.values) : readRows(node, held, sent)
  }
  if (node.type === "union") {
    if (isLeaf(node.leaf) && sent.values.length > 0) return readLeaf(node.leaf, held, sent)
    if (textOf(sent.inside.get("_tag")) === "" && canBeEmpty(node)) return undefined
  }
  return readFields(node, held, sent)
}

interface Kept {
  readonly value: unknown
  /** The secrets and the files people sent, which they have to give again. */
  readonly gone: ReadonlyArray<string>
}

/** `unknown` is what no built-in input draws, such as a file or a `bigint`: only its schema says if text is one. */
const takesText = (leaf: FieldMeta, value: unknown) =>
  !Predicate.isString(value) || Schema.is(Schema.toEncoded(Schema.make(leaf.ast)))(value)

/** What may go back to the page. A secret is one for the schema, or one drawn in a password input. */
const sendable = (node: Node | undefined, value: unknown, path: string, sent: Sent | undefined): Kept => {
  if (isEmpty(value)) return { value, gone: [] }
  const hasFile = isFile(value) || (Array.isArray(value) && value.some(isFile))
  if (hasFile || (isLeaf(node) && ((sent !== undefined && says(sent, "secret")) || hidesSecret(node)))) {
    const isGiven = node !== undefined && sent !== undefined && isAnswered(node, value, sent)
    return { value: undefined, gone: isGiven ? [path] : [] }
  }
  // The page reads the draft with the types of the schema, and anyone can post `oops` for a date.
  if (isLeaf(node) && !(node.type === "unknown" ? takesText(node, value) : fits(node, value))) {
    return { value: undefined, gone: [] }
  }
  if (node?.type === "union" && !Predicate.isObject(value)) return sendable(node.leaf, value, path, sent)
  if (node === undefined || isLeaf(node) || !Predicate.isObjectOrArray(value)) return { value, gone: [] }
  const visit = (key: string, held: unknown) => {
    const field = lookup(node, key, value)
    // Sent from a branch people left: nothing here says whether it is a secret.
    if (field === undefined && sent?.inside.has(key)) return { field, value: undefined, gone: [] }
    return { field, ...sendable(field, held, child(path, key), sent?.inside.get(key)) }
  }
  if (Array.isArray(value)) {
    const rows = Array.from(value, (held: unknown, index) => {
      const { field, gone, value } = visit(String(index), held)
      const isTaken = field !== undefined && value === undefined && held !== undefined
      return { gone, value: isTaken ? write(field, undefined, "", undefined) : value }
    })
    return { value: rows.map(({ value }) => value), gone: rows.flatMap(({ gone }) => gone) }
  }
  return Object.entries(value).reduce((kept: Kept, [key, held]) => {
    const next = visit(key, held)
    if (Object.is(next.value, held)) return kept
    return { value: put(node, kept.value, key, next.value), gone: [...kept.gone, ...next.gone] }
  }, { value, gone: [] })
}

/** Without the text typed, which some of our errors carry for their message. The params of a schema are its own. */
const withoutText = (issue: ValidationIssue): ValidationIssue =>
  !("message" in issue) && issue.params !== undefined && "actualValue" in issue.params
    ? { ...issue, params: { ...issue.params, actualValue: "<redacted>" } }
    : issue

/** Whether a field always sends something once drawn. A list of rows without rows doesn't. */
const isAlwaysSent = (node: Node) =>
  node.type !== "array" || node.rest?.type === "select" || node.rest?.type === "boolean"

const readerFor = memoize((schema: Schema.Codec<unknown, unknown>) => {
  const root = describe(schema)
  const validate = issuesFor(schema)
  return (entries: PostedEntries, initial: unknown, lists: UnfilledRows | undefined): Read<unknown> => {
    const sent = sentIn(entries)
    const sentAt = (path: string) => segments(path).reduce((at: Sent | undefined, key) => at?.inside.get(key), sent)
    const start = init(root, initial)
    const read = replace(root, start, readNode(root, start.draft, sent))
    const { draft } = read
    /** Whether `path` is in a union that was on another branch when the page was drawn. */
    const isNew = (path: string) =>
      around(path).some((outer) =>
        leftBranch(sentAt(child(outer, "_tag"))) !== undefined && lookup(root, outer, draft)?.type === "union"
      )
    // A blank `initial` holds on purpose says nothing about the same name in another branch.
    const blanks = read.blanks.filter((path) => !isNew(indexPath(read.rowKeys, path) ?? path))
    const state = { ...read, blanks }
    const isDrawn = (path: string) => {
      if (isNew(path)) return false
      const [node, found] = [lookup(root, path, draft), sentAt(path)]
      if (node !== undefined && found !== undefined && isAnswered(node, get(draft, path), found)) return true
      // A group of boxes sends its items under its own name.
      const list = segments(path).slice(0, -1).join(".")
      return lookup(root, list, draft)?.type === "array" && (sentAt(list)?.values.length ?? 0) > 0
    }
    // Every built-in control sends its name, also when it is empty: without it nobody saw the field.
    const { draft: filled, kept: rows } = withoutUnfilled(root, draft, lists)
    const unseen = unfilled(root, state, (_, node) => isAlwaysSent(node))
      .filter((path) => isKept(rows, path) && !isDrawn(path))
    const result = errorsOnPage(validate(filled), rows)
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
    const shown = [...found, ...again]
      .map((issue) => {
        const at = sentAt(issue.path)
        return at !== undefined && says(at, "secret") ? withoutText(issue) : issue
      })
    const baseline = sendable(root, start.draft, "", sent).value
    const posted: Posted = {
      session: { state: submit({ ...replace(root, state, kept.value), baseline }), shown, isValid: shown.length === 0 }
    }
    return Result.isSuccess(result) && unseen.length === 0
      ? { ok: true, value: result.success, state: rows.size === 0 ? posted : { ...posted, kept: rows } }
      : { ok: false, state: posted }
  }
})

/**
 * Reads what the browser posts when it submits a form by itself, before the page's code has loaded or without
 * JavaScript. It checks the values with the schema of the form, as a submit on the page does.
 *
 * `state` draws the form again, with what people typed and the errors: pass it to `Form` as `from`. In it these are
 * empty: a file, a `Schema.Redacted`, a `Schema.RedactedFromValue`, and what people typed in a password input that
 * `Input` drew.
 *
 * Anyone can post any field of the schema, also one the page doesn't draw. Names outside the schema are ignored.
 *
 * @example
 * ```ts
 * const posted = OmegaForm.read(ContactForm, await request.formData())
 * if (posted.ok) {
 *   // Save `posted.value`, then redirect with a 303.
 * } else {
 *   // Draw the page again, with `props: { from: posted.state }` on `ContactForm.Form`.
 * }
 * ```
 */
export const read = <T, E>(
  form: { readonly schema: Schema.Codec<T, E>; readonly omitUnfilledRows?: UnfilledRows | undefined },
  data: PostedEntries,
  options?: {
    /**
     * The `initial` the page was drawn with. A field the page doesn't draw keeps its value from here.
     */
    readonly initial?: Initial<E> | undefined
  }
): Read<T> =>
  // SAFETY: the reader of a schema decodes with that schema.
  readerFor(form.schema)(data, options?.initial, form.omitUnfilledRows) as Read<T>
