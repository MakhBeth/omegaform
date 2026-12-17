import { Effect, Equal, Exit, Match, Predicate, Redacted, Schema, type SchemaAST as AST } from "effect"
import {
  acceptsNullish,
  type ArrayNode,
  type Branch,
  type FieldMeta,
  lookup,
  type Node,
  type StructNode,
  type UnionNode
} from "./meta.ts"
import { get, has, put, remove, segments, set } from "./path.ts"

/** Text typed into a number field that isn't a number yet, such as `-` or `1,`. */
const PendingNumber = Schema.TaggedStruct("PendingNumber", { text: Schema.String })
export type PendingNumber = typeof PendingNumber.Type

export const pendingNumber = (text: string): PendingNumber => PendingNumber.make({ text })

const isPendingNumber = Schema.is(PendingNumber)

type Fields = Readonly<Record<string, unknown>>

/** What `fresh` gives a key that stays out of the draft. */
const absent: unique symbol = Symbol("absent")

const isLeaf = (node: Node): node is FieldMeta => node.type !== "struct" && node.type !== "array" && node.type !== "union"

const fieldOf = (struct: StructNode, key: string): Node | undefined =>
  Object.hasOwn(struct.fields, key) ? struct.fields[key] : undefined

/** A secret lives in the draft as the text typed: a `Redacted` from `initial` or from a default is opened. */
const open = (node: Node | undefined, value: unknown): unknown =>
  node !== undefined && isLeaf(node) && node.secret !== undefined && Redacted.isRedacted(value)
    ? Redacted.value(value)
    : value

type Codec = Schema.Codec<unknown, unknown>

const encoded = (codec: Codec, value: unknown): { readonly value: unknown } | undefined => {
  const exit = Schema.encodeUnknownExit(codec)(value)
  return Exit.isSuccess(exit) ? { value: exit.value } : undefined
}

/**
 * The default the schema declares for a node, on the side a form edits. One that is asynchronous or needs a
 * service ends in a failed `Exit`, and counts as none.
 */
const declaredDefault = (node: Node): { readonly value: unknown } | undefined => {
  const constructed = node.ast.context?.constructorDefault
  if (constructed !== undefined) {
    const exit = Effect.runSyncExit(constructed)
    const found = Exit.isSuccess(exit) ? encoded(Schema.make<Codec>(node.ast), exit.value) : undefined
    if (found !== undefined) return found
  }
  if (!node.optionalKey) return undefined
  // A decoding default fills a missing key, so decoding one and encoding the result back finds it.
  const holder = Schema.Struct({ value: Schema.make<Codec>(node.ast) })
  const decoded = Schema.decodeUnknownExit(holder)({})
  if (Exit.isFailure(decoded) || !Object.hasOwn(decoded.value, "value")) return undefined
  const found = encoded(holder, decoded.value)?.value
  return Predicate.isObject(found) && Object.hasOwn(found, "value") ? { value: found["value"] } : undefined
}

/** The first branch whose `_tag` the schema fills by itself, as `TaggedStruct` does. */
const defaultBranch = (union: UnionNode): Branch | undefined =>
  union.branches.find((branch) => {
    const tag = fieldOf(branch.node, "_tag")
    return tag !== undefined && declaredDefault(tag) !== undefined
  })

const branchOf = (union: UnionNode, value: Fields): Branch | undefined =>
  Object.hasOwn(value, "_tag")
    ? union.branches.find((branch) => branch.tags.some((tag) => tag === value["_tag"]))
    : defaultBranch(union)

// `building` holds the structs around the value being made. Meeting one of them again means a recursive
// schema, and the key stays out instead of growing forever.
type Building = ReadonlySet<AST.Objects>

const outside: Building = new Set()

const inside = (building: Building, struct: StructNode): Building => new Set(building).add(struct.objects)

/** The value a key gets when the draft doesn't have it yet. */
const fresh = (node: Node, building: Building): unknown => {
  const declared = declaredDefault(node)
  if (declared !== undefined) return fill(node, declared.value, building)
  if (node.optionalKey) return absent
  if (node.nullable !== false) return node.nullable === "null" ? null : undefined
  switch (node.type) {
    case "struct":
      return create(node, building)
    case "union": {
      const branch = defaultBranch(node)
      return branch === undefined ? {} : create(branch.node, building)
    }
    case "string":
      return ""
    case "boolean":
      return false
    case "array":
      // A list starts with no rows; a tuple or a non-empty array waits for the ones it needs.
      return node.elements.length === 0 ? [] : absent
    default:
      return absent
  }
}

const create = (struct: StructNode, building: Building): unknown =>
  building.has(struct.objects) ? absent : complete(struct, {}, building, false)

/** Gives the missing fields of a struct their initial values, and with `deep` completes the present ones too. */
const complete = (struct: StructNode, value: Fields, building: Building, deep: boolean): Fields => {
  const within = inside(building, struct)
  let next: Record<string, unknown> | undefined
  for (const [key, field] of Object.entries(struct.fields)) {
    const present = Object.hasOwn(value, key)
    const before = value[key]
    const after = present ? (deep ? fill(field, before, within) : before) : fresh(field, within)
    if (after !== absent && !(present && Object.is(before, after))) put(next ??= { ...value }, key, after)
  }
  return next ?? value
}

const mapRows = (
  array: ArrayNode,
  rows: ReadonlyArray<unknown>,
  f: (row: Node, value: unknown) => unknown
): ReadonlyArray<unknown> => {
  let next: Array<unknown> | undefined
  rows.forEach((value, index) => {
    const row = array.elements[index] ?? array.rest
    const after = row === undefined ? value : f(row, value)
    if (!Object.is(value, after)) (next ??= rows.slice())[index] = after
  })
  return next ?? rows
}

/** Gives each field of `value` that `fieldAt` knows what `f` makes of it. */
const mapFields = (
  value: Fields,
  fieldAt: (key: string) => Node | undefined,
  f: (field: Node, value: unknown) => unknown
): Fields => {
  let next: Record<string, unknown> | undefined
  for (const [key, before] of Object.entries(value)) {
    const field = fieldAt(key)
    const after = field === undefined ? before : f(field, before)
    if (!Object.is(before, after)) put(next ??= { ...value }, key, after)
  }
  return next ?? value
}

/** Walks a value the draft already has and completes it everywhere. */
const fill = (node: Node, value: unknown, building: Building): unknown => {
  switch (node.type) {
    case "struct":
      return Predicate.isObject(value) ? complete(node, value, building, true) : value
    case "union": {
      if (!Predicate.isObject(value)) return value
      const branch = branchOf(node, value)
      return branch === undefined ? value : complete(branch.node, value, building, true)
    }
    case "array":
      return Array.isArray(value) ? mapRows(node, value, (row, item) => fill(row, item, building)) : value
    default:
      return open(node, value)
  }
}

/**
 * The draft a form starts from: `initial` with every missing key given its initial value, at any depth.
 * A key `initial` has stays as it is, even when it holds `undefined`.
 */
export const initDraft = (root: Node, initial?: unknown): unknown => {
  if (initial !== undefined) return fill(root, initial, outside)
  const value = fresh(root, outside)
  return value === absent ? undefined : value
}

// A struct the write brought into being, and a union whose tag it changed, get the initial values of the
// fields they lack. What they already hold stays.
const settle = (root: Node, before: unknown, after: unknown, keys: ReadonlyArray<string>): unknown => {
  let next = after
  let building = outside
  for (let depth = 0; depth < keys.length; depth++) {
    const path = keys.slice(0, depth).join(".")
    const node = lookup(root, path, next)
    const value = get(next, path)
    if (node === undefined || !Predicate.isObject(value)) continue
    const struct = Match.value(node).pipe(
      Match.discriminators("type")({ struct: (struct) => struct, union: (union) => branchOf(union, value)?.node }),
      Match.orElse(() => undefined)
    )
    if (struct === undefined) continue
    const created = !Predicate.isObject(get(before, path))
    const retagged = node.type === "union" && depth === keys.length - 1 && keys[depth] === "_tag"
    if (created || retagged) next = set(next, path, complete(struct, value, building, false))
    building = inside(building, struct)
  }
  return next
}

const change = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  if (has(draft, path) && Equal.equals(get(draft, path), value)) return draft
  const next = set(draft, path, value)
  return next === draft ? draft : settle(root, draft, next, segments(path))
}

const emptyValue = (node: Node | undefined, row: boolean): unknown => {
  if (node?.nullable === "null") return null
  // An optional key decodes the same without the key as with `undefined`, and it started without the key.
  // A row keeps its place, so the ones after it don't move.
  if (node?.optionalKey) return row ? undefined : absent
  if (node?.nullable === "undefined") return undefined
  if (node?.type === "string") return ""
  if (node?.type === "boolean") return false
  if (node?.type === "array" && node.elements.length === 0) return []
  // Taking out a row would move the ones after it.
  return row ? undefined : absent
}

/**
 * Empties a field: `null` when the schema takes it, no key when it is optional, `undefined` when the schema
 * takes it, else an empty value. Emptying the tag of a union that may be empty empties the union.
 */
export const clear = (root: Node, draft: unknown, path: string): unknown => {
  const keys = segments(path)
  const parent = keys.slice(0, -1).join(".")
  const around = lookup(root, parent, draft)
  if (around?.type === "union" && keys.at(-1) === "_tag" && (around.nullable !== false || around.optionalKey)) {
    return clear(root, draft, parent)
  }
  const empty = emptyValue(lookup(root, path, draft), around?.type === "array")
  return empty === absent ? remove(draft, path) : change(root, draft, path, empty)
}

/**
 * Writes a value at `path`. `""`, `null` and `undefined` empty the field as `clear` does. A struct, a row or a
 * list written whole gets its missing fields, as `initDraft` gives them.
 */
export const write = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  if (value === "" || value === null || value === undefined) return clear(root, draft, path)
  const node = lookup(root, path, draft)
  return change(root, draft, path, node === undefined ? value : fill(node, value, outside))
}

/** The text of a number still being typed at `path`, if there is one. */
export const pendingText = (root: Node, draft: unknown, path: string): string | undefined => {
  const node = lookup(root, path, draft)
  if (node?.type !== "number") return undefined
  const value = get(draft, path)
  return isPendingNumber(value) ? value.text : undefined
}

const prepareLeaf = (meta: FieldMeta, value: unknown): unknown => {
  const bare = (inner: unknown) => meta.type === "number" && isPendingNumber(inner) ? inner.text : inner
  if (meta.secret === undefined) return bare(value)
  // `null` or `undefined` the field itself takes stays out of the `Redacted`; one only the inside takes goes in.
  if ((value === null || value === undefined) && acceptsNullish(meta.ast, value)) return value
  const before = Redacted.isRedacted(value) ? Redacted.value(value) : value
  const inner = bare(before)
  if (!meta.secret.wrapped) return inner
  // The schema wants a `Redacted` with its own label, and the draft holds the text.
  return Redacted.isRedacted(value) && Object.is(before, inner) && value.label === meta.secret.label
    ? value
    : Redacted.make(inner, { label: meta.secret.label })
}

const prepare = (node: Node, value: unknown): unknown => {
  switch (node.type) {
    case "struct":
      return Predicate.isObject(value) ? mapFields(value, (key) => fieldOf(node, key), prepare) : value
    case "union": {
      if (!Predicate.isObject(value)) return node.leaf === undefined ? value : prepare(node.leaf, value)
      const chosen = node.branches.filter((branch) => branch.tags.some((tag) => tag === value["_tag"]))
      const branches = chosen.length > 0 ? chosen : node.branches
      return mapFields(value, (key) => branches.map((branch) => fieldOf(branch.node, key)).find(Boolean), prepare)
    }
    case "array":
      return Array.isArray(value) ? mapRows(node, value, prepare) : value
    default:
      return prepareLeaf(node, value)
  }
}

/**
 * What the decoder receives for a draft: numbers still being typed as their text, so the schema reports
 * them, and secrets as the schema wants them, in a `Redacted` with its label or bare.
 */
export const candidate = (root: Node, draft: unknown): unknown => prepare(root, draft)
