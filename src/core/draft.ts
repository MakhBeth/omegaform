import { Effect, Equal, Exit, Predicate, Redacted, Result, Schema, SchemaAST as AST } from "effect"
import { type ArrayNode, type Branch, type FieldMeta, lookup, type Node, type StructNode, type UnionNode } from "./meta.ts"
import { get, has, put, remove, segments, set } from "./path.ts"

/** Text typed into a number field that isn't a number yet, such as `-` or `1,`. */
export interface PendingNumber {
  readonly _tag: "PendingNumber"
  readonly text: string
}

export const pendingNumber = (text: string): PendingNumber => ({ _tag: "PendingNumber", text })

const isPendingNumber = (value: unknown): value is PendingNumber =>
  Predicate.isObject(value) && value["_tag"] === "PendingNumber" && Predicate.isString(value["text"])

type Fields = Readonly<Record<string, unknown>>

/** What `fresh` gives a key that stays out of the draft. */
const absent: unique symbol = Symbol("absent")

const isLeaf = (node: Node): node is FieldMeta => node.type !== "struct" && node.type !== "array" && node.type !== "union"

const fieldOf = (struct: StructNode, key: string): Node | undefined =>
  Object.hasOwn(struct.fields, key) ? struct.fields[key] : undefined

/** A secret lives in the draft as a `Redacted`, whatever the schema decodes. */
const seal = (node: Node | undefined, value: unknown): unknown =>
  node !== undefined && isLeaf(node) && node.secret !== undefined && value !== null && value !== undefined &&
    !Redacted.isRedacted(value)
    ? Redacted.make(value)
    : value

/** A value a union holds in its leaf member, not in one of its structs. */
const isLeafValue = (value: unknown): boolean => !Predicate.isObject(value) || Redacted.isRedacted(value)

type Codec = Schema.Codec<unknown, unknown>

// Whether the node holds itself somewhere below: there Effect's `make` may never end.
const isRecursive = (node: Node): boolean => {
  const walk = (current: Node, seen: ReadonlySet<AST.AST>): boolean => {
    const own = current.type === "struct" ? current.shape : current.ast
    if (current.type !== "struct" && current.type !== "array" && current.type !== "union") return false
    if (seen.has(own)) return true
    const inner = new Set(seen).add(own)
    switch (current.type) {
      case "struct":
        return Object.values(current.fields).some((field) => walk(field, inner))
      case "array":
        return [...current.elements, ...(current.rest === undefined ? [] : [current.rest])].some((row) => walk(row, inner))
      case "union":
        return current.branches.some((branch) => walk(branch.node, inner)) ||
          (current.leaf !== undefined && walk(current.leaf, inner))
    }
  }
  return walk(node, new Set())
}

// A default may leave out what has a default of its own, which the schema's `make` fills in.
const made = (ast: AST.AST, value: unknown): unknown => {
  try {
    return Schema.make<Codec>(ast).make(value)
  } catch {
    return value
  }
}

const encoded = (codec: Codec, value: unknown): { readonly value: unknown } | undefined => {
  const result = Schema.encodeUnknownResult(codec)(value)
  return Result.isSuccess(result) ? { value: result.success } : undefined
}

/** The default the schema declares for a node, on the side a form edits. */
const declaredDefault = (node: Node): { readonly value: unknown } | undefined => {
  try {
    const constructed = node.ast.context?.constructorDefault
    if (constructed !== undefined) {
      const exit = Effect.runSyncExit(constructed)
      const codec = Schema.make<Codec>(node.ast)
      const found = Exit.isSuccess(exit)
        ? encoded(codec, exit.value) ?? (isRecursive(node) ? undefined : encoded(codec, made(node.ast, exit.value)))
        : undefined
      if (found !== undefined) return found
    }
    if (!node.optionalKey) return undefined
    // A decoding default fills a missing key, so decoding one and encoding the result back finds it.
    const holder = Schema.Struct({ value: Schema.make<Codec>(node.ast) })
    const decoded = Schema.decodeUnknownResult(holder)({})
    if (Result.isFailure(decoded) || !Object.hasOwn(decoded.success, "value")) return undefined
    const found = encoded(holder, decoded.success)?.value
    return Predicate.isObject(found) && Object.hasOwn(found, "value") ? { value: found["value"] } : undefined
  } catch {
    // A default that is asynchronous or needs a service can't be read here.
    return undefined
  }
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

// What surrounds the value being made. Meeting one of its structs again means a recursive schema, and the
// key stays out instead of growing forever. A default met again inside its own value would grow the same
// way, so past the first one the plain rules apply.
interface Building {
  readonly shapes: ReadonlySet<AST.Objects>
  readonly defaults: ReadonlySet<AST.AST>
}

const outside: Building = { shapes: new Set(), defaults: new Set() }

const inside = (building: Building, struct: StructNode): Building => ({
  ...building,
  shapes: new Set(building.shapes).add(struct.shape)
})

/** The value a key gets when the draft doesn't have it yet. */
const fresh = (node: Node, building: Building): unknown => {
  const declared = building.defaults.has(node.ast) ? undefined : declaredDefault(node)
  if (declared !== undefined) {
    return fill(node, declared.value, { ...building, defaults: new Set(building.defaults).add(node.ast) })
  }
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
      return seal(node, "")
    case "boolean":
      return seal(node, false)
    case "array":
      // A list starts with no rows; a tuple or a non-empty array waits for the ones it needs.
      return node.elements.length === 0 ? [] : absent
    default:
      return absent
  }
}

const create = (struct: StructNode, building: Building): unknown =>
  building.shapes.has(struct.shape) ? absent : complete(struct, {}, building, false)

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

/** A field of a union with no branch chosen yet: the first branch that has it says what it is. */
const anyBranch = (union: UnionNode) => (key: string): Node | undefined =>
  union.branches.map((branch) => fieldOf(branch.node, key)).find(Boolean)

/** Walks a value the draft already has and completes it everywhere. */
const fill = (node: Node, value: unknown, building: Building): unknown => {
  switch (node.type) {
    case "struct":
      return Predicate.isObject(value) ? complete(node, value, building, true) : value
    case "union": {
      if (isLeafValue(value)) return node.leaf === undefined ? value : fill(node.leaf, value, building)
      const fields = value as Fields
      const branch = branchOf(node, fields)
      const fillIn = (field: Node, inner: unknown) => fill(field, inner, building)
      if (branch === undefined) return mapFields(fields, anyBranch(node), fillIn)
      // What another branch left keeps the shape that branch gives it, secrets closed included.
      const others = (key: string) => fieldOf(branch.node, key) === undefined ? anyBranch(node)(key) : undefined
      return mapFields(complete(branch.node, fields, building, true), others, fillIn)
    }
    case "array":
      return Array.isArray(value) ? mapRows(node, value, (row, item) => fill(row, item, building)) : value
    default:
      return seal(node, value)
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

// A struct the write brought into being gets the initial values of the fields it lacks. A union whose tag
// the write changed gets them too, and what it already holds is completed for the new branch. What they
// already hold stays.
const settle = (root: Node, before: unknown, after: unknown, keys: ReadonlyArray<string>): unknown => {
  let next = after
  let building = outside
  for (let depth = 0; depth < keys.length; depth++) {
    const path = keys.slice(0, depth).join(".")
    const node = lookup(root, path, next)
    const value = get(next, path)
    if (node === undefined || !Predicate.isObject(value)) continue
    const struct = node.type === "struct" ? node : node.type === "union" ? branchOf(node, value)?.node : undefined
    if (struct === undefined) continue
    const created = !Predicate.isObject(get(before, path))
    const retagged = node.type === "union" && depth === keys.length - 1 && keys[depth] === "_tag"
    if (created || retagged) next = set(next, path, complete(struct, value, building, retagged))
    building = inside(building, struct)
  }
  return next
}

// `set` guesses a missing container from the key after it, and a struct's key may look like a row: the
// schema decides instead.
const containers = (root: Node, draft: unknown, keys: ReadonlyArray<string>): unknown => {
  let next = draft
  for (let depth = 0; depth < keys.length; depth++) {
    const path = keys.slice(0, depth).join(".")
    const node = lookup(root, path, next)
    if ((node?.type === "struct" || node?.type === "union") && !Predicate.isObject(get(next, path))) {
      next = set(next, path, {})
    }
  }
  return next
}

const change = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  if (has(draft, path) && Equal.equals(get(draft, path), value)) return draft
  const keys = segments(path)
  const next = set(containers(root, draft, keys), path, value)
  return next === draft ? draft : settle(root, draft, next, keys)
}

const emptyValue = (node: Node | undefined, row: boolean): unknown => {
  if (node?.nullable === "null") return null
  // An optional key decodes the same without the key as with `undefined`, and it started without the key.
  // A row keeps its place, so the ones after it don't move.
  if (node?.optionalKey) return row ? undefined : absent
  if (node?.nullable === "undefined") return undefined
  if (node?.type === "string") return seal(node, "")
  if (node?.type === "boolean") return seal(node, false)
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
 * list written whole gets its missing fields and its secrets wrapped, as `initDraft` gives them.
 */
export const write = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  if (value === "" || value === null || value === undefined) return clear(root, draft, path)
  // A field of a branch other than the chosen one is still a field the schema knows.
  const node = lookup(root, path, draft) ?? lookup(root, path)
  return change(root, draft, path, node === undefined ? value : fill(node, value, outside))
}

/** The text of a number still being typed at `path`, if there is one. */
export const pendingText = (root: Node, draft: unknown, path: string): string | undefined => {
  const node = lookup(root, path, draft)
  if (node?.type !== "number") return undefined
  const value = get(draft, path)
  const inner = node.secret !== undefined && Redacted.isRedacted(value) ? Redacted.value(value) : value
  return isPendingNumber(inner) ? inner.text : undefined
}

const prepareLeaf = (meta: FieldMeta, value: unknown): unknown => {
  const bare = (inner: unknown) => meta.type === "number" && isPendingNumber(inner) ? inner.text : inner
  if (meta.secret === undefined || !Redacted.isRedacted(value)) return bare(value)
  const before = Redacted.value(value)
  const inner = bare(before)
  if (!meta.secret.wrapped) return inner
  return Object.is(before, inner) && value.label === meta.secret.label
    ? value
    : Redacted.make(inner, { label: meta.secret.label })
}

const prepare = (node: Node, value: unknown): unknown => {
  switch (node.type) {
    case "struct":
      return Predicate.isObject(value) ? mapFields(value, (key) => fieldOf(node, key), prepare) : value
    case "union": {
      if (isLeafValue(value)) return node.leaf === undefined ? value : prepare(node.leaf, value)
      const fields = value as Fields
      const chosen = node.branches.filter((branch) => branch.tags.some((tag) => tag === fields["_tag"]))
      const branches = chosen.length > 0 ? chosen : node.branches
      return mapFields(fields, (key) => branches.map((branch) => fieldOf(branch.node, key)).find(Boolean), prepare)
    }
    case "array":
      return Array.isArray(value) ? mapRows(node, value, prepare) : value
    default:
      return prepareLeaf(node, value)
  }
}

/**
 * What the decoder receives for a draft: numbers still being typed as their text, so the schema reports
 * them, and secrets as the schema wants them.
 */
export const candidate = (root: Node, draft: unknown): unknown => prepare(root, draft)
