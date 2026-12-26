import { Array as Arr, Equal, Match, Predicate, Result, type Schema } from "effect"
import { memoize } from "effect/Function"
import { type DateParts, pendingDate, pendingTime, readDate, writeDate } from "./date.ts"
import { pendingNumber, write } from "./draft.ts"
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
import { optionsFor } from "./options.ts"
import { child, contains, segments } from "./path.ts"
import type { Session } from "./session.ts"
import type { Initial } from "./shape.ts"
import { change, init, submit, unfilled } from "./state.ts"
import { parseTime } from "./time.ts"
import { type FieldError, issuesFor, type ValidationIssue } from "./validate.ts"

/**
 * The form as it was sent, for drawing it again: pass it to `Form` as `from`. It has no secrets and no files: people
 * type and choose those again.
 */
export interface Posted {
  readonly session: Session<ValidationIssue>
  /**
   * Errors found after `read`, such as those of the `Rejected` your service fails with:
   * `{ ...posted.state, rejected: error.errors }`.
   */
  readonly rejected?: ReadonlyArray<FieldError> | undefined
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
    if (keys.length > deepest) continue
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

/** With a name sent twice the last value counts: a group of radios says an empty one, then the one chosen. */
const textOf = (sent: Sent | undefined): string | undefined => sent?.values.findLast(Predicate.isString)

// The browser sends the lines of a textarea with `\r\n`, and gives them to the page with `\n`.
const lines = (text: string) => text.replaceAll("\r\n", "\n")

const fromText = (leaf: FieldMeta, text: string): unknown => {
  if (text.trim() === "" && leaf.type !== "string") return undefined
  const options = optionsFor(leaf, undefined, undefined, undefined)
  return Match.value(leaf.type).pipe(
    Match.when("select", () => options?.find(({ key }) => key === text)?.value ?? text),
    Match.when("number", () => parseNumber(text) ?? pendingNumber(text)),
    // `on` is what a checkbox without a value sends.
    Match.when("boolean", () => text === "true" || text === "on" ? true : text === "false" ? false : text),
    Match.when("string", () => text === "" ? undefined : lines(text)),
    Match.orElse(() => text)
  )
}

const datePart = (sent: Sent, part: keyof DateParts) => textOf(sent.inside.get(part)) ?? ""

/** `undefined` for an emptied field. One sent as it was drawn keeps what it holds, such as the time after a date. */
const readLeaf = (leaf: FieldMeta, held: unknown, sent: Sent): unknown => {
  if (["day", "month", "year"].some((part) => sent.inside.has(part))) {
    const parts = { day: datePart(sent, "day"), month: datePart(sent, "month"), year: datePart(sent, "year") }
    if (Object.values(parts).every((part) => part.trim() === "")) return undefined
    if (Predicate.isString(held) && Equal.equals(readDate(held), parts)) return held
    return writeDate(parts) ?? pendingDate(parts)
  }
  const value = sent.values.at(-1)
  if (value === undefined) return leaf.type === "boolean" && sent.inside.has("box") ? false : held
  if (Predicate.isString(value)) {
    if (Predicate.isString(held) && lines(held) === lines(value)) return held
    const isTime = sent.inside.has("time") && value.trim() !== ""
    return isTime ? parseTime(value) ?? pendingTime(value) : fromText(leaf, value)
  }
  if (leaf.type !== "unknown") return held
  return isNoFile(value) ? undefined : value
}

/** Several values under the name of a list: ticked boxes, or files. */
const readItems = (item: FieldMeta, values: ReadonlyArray<string | File>): unknown => {
  const items = values.flatMap((value) => {
    if (isFile(value)) return item.type === "unknown" && !isNoFile(value) ? [value] : []
    return fromText(item, value) ?? []
  })
  return items.length === 0 ? undefined : Arr.dedupe(items)
}

/** Whether a name in the post is one of `row`, also when what it says is empty. */
const isDrawn = (row: Node, sent: Sent) => [...sent.inside.keys()].some((key) => lookup(row, key) !== undefined)

const readRows = (list: ArrayNode, held: unknown, sent: Sent): unknown => {
  const before: ReadonlyArray<unknown> = Array.isArray(held) ? held : []
  const rows = before.slice()
  // A row is new only right after the last one, so the number in a name never makes a list longer than the post.
  for (let index = 0; ; index++) {
    const row = list.elements[index] ?? list.rest
    const found = sent.inside.get(String(index))
    const isNew = index >= Math.max(rows.length, list.elements.length)
    if (row === undefined || (found === undefined && isNew)) break
    if (found === undefined) continue
    const read = readNode(row, rows[index], found)
    const isBlank = read === undefined && rows[index] === undefined && !isLeaf(row)
    if (isBlank && isNew && !isDrawn(row, found)) break
    // A row left blank is still a row: its fields say what they need, and others may follow it.
    const value = isBlank && row.nullable === false && isDrawn(row, found) ? row.type === "array" ? [] : {} : read
    if (!Object.is(value, rows[index]) || isNew) rows[index] = value === undefined ? write(row, undefined, "", value) : value
  }
  return Equal.equals(rows, before) ? held : rows
}

const readFields = (node: Node, held: unknown, sent: Sent): unknown =>
  // Which fields a union has depends on its tag.
  [...sent.inside].toSorted(([a], [b]) => Number(b === "_tag") - Number(a === "_tag"))
    .reduce((value: unknown, [key, found]) => {
      const field = lookup(node, key, value)
      if (field === undefined) return value
      const fields = Predicate.isObject(value) ? value : {}
      const before = Object.hasOwn(fields, key) ? fields[key] : undefined
      const after = readNode(field, before, found)
      if (Object.is(after, before) || (isEmpty(after) && isEmpty(before))) return value
      return write(node, fields, key, after)
    }, held)

const canBeEmpty = (union: UnionNode) => union.nullable !== false || union.optionalKey

const readNode = (node: Node, held: unknown, sent: Sent): unknown => {
  if (isLeaf(node)) return readLeaf(node, held, sent)
  if (node.type === "array") {
    return isLeaf(node.rest) && sent.values.length > 0 ? readItems(node.rest, sent.values) : readRows(node, held, sent)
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

const isGiven = ({ inside, values }: Sent) => values.length > 0 || [...inside.keys()].some((key) => key !== "secret")

/** What may go back to the page. A secret is one for the schema, or one drawn in a password input. */
const sendable = (node: Node | undefined, value: unknown, path: string, sent: Sent | undefined): Kept => {
  if (isEmpty(value)) return { value, gone: [] }
  const hasFile = isFile(value) || (Array.isArray(value) && value.some(isFile))
  if (hasFile || (isLeaf(node) && (sent?.inside.has("secret") || hidesSecret(node.ast)))) {
    return { value: undefined, gone: sent !== undefined && isGiven(sent) ? [path] : [] }
  }
  if (node?.type === "union" && !Predicate.isObject(value)) return sendable(node.leaf, value, path, sent)
  if (node === undefined || isLeaf(node) || !Predicate.isObjectOrArray(value)) return { value, gone: [] }
  const visit = (key: string, held: unknown) => {
    const field = lookup(node, key, value)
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
    return { value: write(node, kept.value, key, next.value), gone: [...kept.gone, ...next.gone] }
  }, { value, gone: [] })
}

/** Without the text typed, which some errors carry for their message. */
const withoutText = (issue: ValidationIssue): ValidationIssue =>
  "params" in issue && issue.params !== undefined && "actualValue" in issue.params
    ? { ...issue, params: { ...issue.params, actualValue: "<redacted>" } }
    : issue

const readerFor = memoize((schema: Schema.Codec<unknown, unknown>) => {
  const root = describe(schema)
  const validate = issuesFor(schema)
  return (entries: PostedEntries, initial: unknown): Read<unknown> => {
    const sent = sentIn(entries)
    const start = init(root, initial)
    const state = change(root, start, "", readNode(root, start.draft, sent))
    const { draft } = state
    // Every built-in control sends its name, also when it is empty: without it nobody saw the field.
    const sentAt = (path: string) => segments(path).reduce((at: Sent | undefined, key) => at?.inside.get(key), sent)
    const unseen = unfilled(root, state, (_, node) => node.type === "string").filter((path) => sentAt(path) === undefined)
    const result = validate(draft)
    const found: ReadonlyArray<ValidationIssue> = [
      ...(Result.isFailure(result) ? result.failure : []),
      ...unseen.map((path) => ({ path, key: "validation.empty" }) as const)
    ]
    const kept = sendable(root, draft, "", sent)
    const again = kept.gone
      .filter((path) => !found.some((issue) => contains(path, issue.path)))
      .map((path) => ({ path, key: "validation.again" }) as const)
    const shown = [...Arr.dedupeWith(found, Equal.equals), ...again]
      .map((issue) => sentAt(issue.path)?.inside.has("secret") ? withoutText(issue) : issue)
    const baseline = sendable(root, start.draft, "", sent).value
    const posted: Posted = {
      session: { state: submit({ ...state, draft: kept.value, baseline }), shown, isValid: shown.length === 0 }
    }
    return Result.isSuccess(result) && unseen.length === 0
      ? { ok: true, value: result.success, state: posted }
      : { ok: false, state: posted }
  }
})

/**
 * Reads what the browser posts when it submits a form by itself, before the page's code has loaded or without
 * JavaScript. It checks the values with the schema of the form, as a submit on the page does.
 *
 * `state` draws the form again, with what people typed and the errors: pass it to `Form` as `from`. It never holds a
 * file or a secret: a `Schema.Redacted`, a `Schema.RedactedFromValue`, or what people typed in a password input.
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
  form: { readonly schema: Schema.Codec<T, E> },
  data: PostedEntries,
  options?: {
    /**
     * The `initial` the page was drawn with. A field the page doesn't draw keeps its value from here.
     */
    readonly initial?: Initial<E> | undefined
  }
): Read<T> =>
  // SAFETY: the reader of a schema decodes with that schema.
  readerFor(form.schema)(data, options?.initial) as Read<T>
