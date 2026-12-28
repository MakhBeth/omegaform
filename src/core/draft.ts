import {
  Array as Arr,
  Effect,
  Equal,
  Exit,
  Function,
  Match,
  Option,
  pipe,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  type SchemaAST as AST
} from "effect"
import { dateProblem, hasTime, isPendingDate, isPendingTime, pendingDate, readDate, writeDate } from "./date.ts"
import {
  acceptsNullish,
  type ArrayNode,
  type Branch,
  type FieldMeta,
  lookup,
  type Node,
  type StructNode,
  typesOf,
  type UnionNode
} from "./meta.ts"
import { child, get, has, remove, segments, set } from "./path.ts"

/** Text typed into a number field that isn't a number yet, such as `-` or `1,`. */
const PendingNumber = Schema.TaggedStruct("PendingNumber", { text: Schema.String })
export type PendingNumber = typeof PendingNumber.Type

export const pendingNumber = (text: string): PendingNumber => PendingNumber.make({ text })

export const isPendingNumber = Schema.is(PendingNumber)

type Fields = Record.ReadonlyRecord<string, unknown>

/** What `fresh` gives a key that stays out of the draft. */
const absent: unique symbol = Symbol("absent")

const fieldOf = (struct: StructNode, key: string): Node | undefined =>
  Object.hasOwn(struct.fields, key) ? struct.fields[key] : undefined

/** A secret lives in the draft as the text typed: a `Redacted` from `initial` or from a default is opened. */
const open = (leaf: FieldMeta, value: unknown): unknown =>
  leaf.secret !== undefined && Redacted.isRedacted(value) ? Redacted.value(value) : value

type Codec = Schema.Codec<unknown, unknown>

const encoded = (codec: Codec, value: unknown): { readonly value: unknown } | undefined => {
  const exit = Schema.encodeUnknownExit(codec)(value)
  return Exit.isSuccess(exit) ? { value: exit.value } : undefined
}

const holderOf = (node: Node) => Schema.Struct({ value: Schema.make<Codec>(node.ast) })

const decodedMissing = (node: Node): { readonly value: unknown } | undefined => {
  if (!node.optionalKey) return undefined
  const decoded = Schema.decodeUnknownExit(holderOf(node))({})
  return Exit.isSuccess(decoded) && Object.hasOwn(decoded.value, "value") ? decoded.value : undefined
}

// A decoding default fills a missing key, so decoding one and encoding the result back finds it.
const decodingDefault = (node: Node): { readonly value: unknown } | undefined => {
  const decoded = decodedMissing(node)
  const found = decoded === undefined ? undefined : encoded(holderOf(node), decoded)?.value
  if (Predicate.isObject(found) && Object.hasOwn(found, "value")) return { value: found["value"] }
  // `encodingStrategy: "omit"` drops the key. The value itself will do, when it decodes to the same one.
  if (decoded === undefined || node.type !== "struct") return undefined
  const again = Schema.decodeExit(holderOf(node))(decoded)
  return Exit.isSuccess(again) && Equal.equals(again.value, decoded) ? decoded : undefined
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
  return decodingDefault(node)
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

const inside = (building: Building, struct: StructNode): Building => new Set([...building, struct.objects])

const emptyByType = {
  string: () => "",
  boolean: () => false,
  // A list can be empty. A tuple or a non-empty array needs its required rows.
  array: (array: ArrayNode) => array.elements.length === 0 ? [] : absent
}

/** The value a key gets when the draft doesn't have it yet. */
const fresh = (node: Node, building: Building): unknown => {
  const declared = declaredDefault(node)
  if (declared !== undefined) return fill(node, declared.value, building)
  return Match.value(node).pipe(
    Match.when({ optionalKey: true }, () => absent),
    Match.when({ nullable: "null" }, () => null),
    Match.when({ nullable: "undefined" }, () => undefined),
    Match.discriminators("type")({
      ...emptyByType,
      struct: (struct) => create(struct, building),
      union: (union) => {
        const branch = defaultBranch(union)
        return branch === undefined ? {} : create(branch.node, building)
      }
    }),
    Match.orElse(() => absent)
  )
}

const create = (struct: StructNode, building: Building): unknown =>
  building.has(struct.objects) ? absent : complete(struct, {}, building, false)

const changed = (before: unknown, after: unknown) =>
  Object.is(before, after) ? Result.failVoid : Result.succeed(after)

const withChanges = (value: Fields) => (changes: Fields): Fields =>
  Record.isEmptyReadonlyRecord(changes) ? value : { ...value, ...changes }

/** Gives the missing fields of a struct their initial values, and with `deep` completes the present ones too. */
const complete = (struct: StructNode, value: Fields, building: Building, deep: boolean): Fields => {
  const within = inside(building, struct)
  return pipe(
    struct.fields,
    Record.filterMap((field, key) => {
      if (!Record.has(value, key)) return changed(absent, fresh(field, within))
      if (!deep) return Result.failVoid
      const before = value[key]
      return changed(before, fill(field, before, within))
    }),
    withChanges(value)
  )
}

const sameRows = Arr.makeEquivalence(Object.is)

const mapRows = (
  array: ArrayNode,
  rows: ReadonlyArray<unknown>,
  f: (row: Node, value: unknown) => unknown
): ReadonlyArray<unknown> =>
  pipe(
    rows,
    Arr.map((value, index) => {
      const row = array.elements[index] ?? array.rest
      return row === undefined ? value : f(row, value)
    }),
    (next) => sameRows(rows, next) ? rows : next
  )

/** Gives each field of `value` that `fieldAt` knows what `f` makes of it. */
const mapFields = (
  value: Fields,
  fieldAt: (key: string) => Node | undefined,
  f: (field: Node, value: unknown) => unknown
): Fields =>
  pipe(
    value,
    Record.filterMap((before, key) => {
      const field = fieldAt(key)
      return field === undefined ? Result.failVoid : changed(before, f(field, before))
    }),
    withChanges(value)
  )

/** Walks a value the draft already has and completes it everywhere. */
const fill = (node: Node, value: unknown, building: Building): unknown =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      struct: (struct) => Predicate.isObject(value) ? complete(struct, value, building, true) : value,
      union: (union) => {
        if (!Predicate.isObject(value)) return value
        const branch = branchOf(union, value)
        return branch === undefined ? value : complete(branch.node, value, building, true)
      },
      array: (array) => Array.isArray(value) ? mapRows(array, value, (row, item) => fill(row, item, building)) : value
    }),
    Match.orElse((leaf) => open(leaf, value))
  )

/**
 * The draft a form starts from: `initial` with every missing key given its initial value, at any depth.
 * A key `initial` has stays as it is, even when it holds `undefined`.
 */
export const initDraft = (root: Node, initial?: unknown): unknown => {
  if (initial !== undefined) return fill(root, initial, outside)
  const value = fresh(root, outside)
  return value === absent ? undefined : value
}

/** The struct whose fields `value` has: the node itself, or the branch a union is on. */
export const structAt = (node: Node, value: Fields): StructNode | undefined =>
  Match.value(node).pipe(
    Match.discriminators("type")({ struct: (struct) => struct, union: (union) => branchOf(union, value)?.node }),
    Match.orElse(() => undefined)
  )

const isUnfinished = (value: unknown) => isPendingNumber(value) || isPendingDate(value) || isPendingTime(value)

const isFields = (value: unknown): value is Fields =>
  Predicate.isObject(value) && !Predicate.isDate(value) && !isUnfinished(value)

/** Whether what a path holds was written in a field of text. */
type WasText = (path: string) => boolean

const leafHolds = (leaf: FieldMeta, value: unknown, path: string, wasText: WasText): boolean =>
  Match.value(leaf).pipe(
    Match.discriminatorsExhaustive("type")({
      select: ({ options }) => options.some((option) => option === value),
      number: () => Predicate.isNumber(value) || isPendingNumber(value),
      boolean: () => Predicate.isBoolean(value),
      // Only text gives an unfinished time. Of an unfinished date a text input shows nothing, and the submit would
      // still report it.
      string: () => Predicate.isString(value) || isPendingTime(value) || (isPendingDate(value) && wasText(path)),
      date: ({ encoded }) => {
        if (isPendingDate(value)) return true
        if (encoded === "Date") return Predicate.isDate(value)
        return Predicate.isString(value) && (encoded === "string" || dateProblem(readDate(value)) === undefined)
      },
      unknown: () => !isUnfinished(value)
    })
  )

/** Whether the whole of `value` fits `node`. The fields it lacks don't count. */
const holds = (node: Node, value: unknown, path: string, wasText: WasText): boolean => {
  if (value === null || value === undefined) return acceptsNullish(node.ast, value)
  const fieldsHold = (struct: StructNode, held: Fields) =>
    Record.every(struct.fields, (field, key) =>
      !Record.has(held, key) || holds(field, held[key], child(path, key), wasText))
  return Match.value(node).pipe(
    Match.discriminators("type")({
      struct: (struct) => isFields(value) && fieldsHold(struct, value),
      union: (union) => {
        if (!isFields(value)) return union.leaf !== undefined && holds(union.leaf, value, path, wasText)
        if (Record.isEmptyReadonlyRecord(value)) return true
        if (union.tag === undefined || !Record.has(value, "_tag")) return union.branches.some((branch) => fieldsHold(branch.node, value))
        const branch = branchOf(union, value)
        return branch !== undefined && fieldsHold(branch.node, value)
      },
      array: (array) =>
        Array.isArray(value) && value.every((item: unknown, index) => {
          const row = array.elements[index] ?? array.rest
          // An empty row is one nobody has filled in.
          return row !== undefined && (item === undefined || holds(row, item, child(path, String(index)), wasText))
        })
    }),
    Match.orElse((leaf) =>
      leafHolds(leaf, value, path, wasText) || (!isUnfinished(value)
        && typesOf(leaf).some((type) => type.type !== "unknown" && leafHolds(type, value, path, wasText))))
  )
}

/** Whether a page can draw `value` in `node`, as what people wrote or as what it holds. */
export const fits = (node: Node, value: unknown): boolean => holds(node, value, "", () => true)

/** The fields of the branch a union is now on: the ones it can't hold start again. */
const refit = (struct: StructNode, value: Fields, building: Building, path: string, wasText: WasText): Fields => {
  const within = inside(building, struct)
  const next = complete(struct, value, building, false)
  const changes = Record.filterMap(struct.fields, (field, key) => {
    if (!Record.has(value, key)) return Result.failVoid
    const before = value[key]
    const at = child(path, key)
    if (isFields(before)) {
      const inner = structAt(field, before)
      if (inner !== undefined) return changed(before, refit(inner, before, within, at, wasText))
    }
    return changed(before, holds(field, before, at, wasText) ? fill(field, before, within) : fresh(field, within))
  })
  return Record.isEmptyReadonlyRecord(changes)
    ? next
    : Record.filter({ ...next, ...changes }, (after) => after !== absent)
}

// A struct the write brought into being gets the initial values of the fields it lacks. A union whose tag it
// changed also restarts the fields the new branch can't hold.
const settle = (root: Node, before: unknown, after: unknown, keys: ReadonlyArray<string>): unknown =>
  Arr.reduce(keys, { draft: after, building: outside }, (made, key, depth) => {
    const path = keys.slice(0, depth).join(".")
    const node = lookup(root, path, made.draft)
    const value = get(made.draft, path)
    if (node === undefined || !Predicate.isObject(value)) return made
    const struct = structAt(node, value)
    if (struct === undefined) return made
    const building = inside(made.building, struct)
    if (node.type === "union" && depth === keys.length - 1 && key === "_tag") {
      const wasText = (at: string) => {
        const left = lookup(root, at, before)
        if (left !== undefined) return left.type === "string"
        // Written in a branch before that one, and only the schema can still say which.
        const inner = segments(at).slice(depth).join(".")
        return node.branches.every((branch) => lookup(branch.node, inner, value)?.type !== "date")
      }
      return { draft: set(made.draft, path, refit(struct, value, made.building, path, wasText)), building }
    }
    const created = !Predicate.isObject(get(before, path))
    if (!created) return { draft: made.draft, building }
    return { draft: set(made.draft, path, complete(struct, value, made.building, false)), building }
  }).draft

const change = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  if (has(draft, path) && Equal.equals(get(draft, path), value)) return draft
  const next = set(draft, path, value)
  return next === draft ? draft : settle(root, draft, next, segments(path))
}

// Memoized: an outline asks at every edit, and finding the default decodes.
const comesBack = Function.memoize((node: Node): boolean => {
  const value = decodedMissing(node)?.value
  // `OptionFromOptionalKey` decodes a missing key as `None`: nothing came back.
  return value !== undefined && value !== null && !(Option.isOption(value) && Option.isNone(value))
})

const needsNull = (node: Node | undefined): node is StructNode =>
  node?.type === "struct" && node.nullable === "undefined" && acceptsNullish(node.ast, null) && comesBack(node)

// Without its key, a list with a decoding default would be saved as that default.
const needsList = (node: Node | undefined): boolean =>
  node?.type === "array" && node.rest !== undefined && node.nullable !== "null" && comesBack(node)

// Clearing an optional nullable key explicitly writes null. A fresh draft omits it.
export const emptyValue = Match.type<Node | undefined>().pipe(
  Match.when(needsNull, () => null),
  Match.when(needsList, () => []),
  Match.when({ nullable: "null" }, () => null),
  Match.when({ optionalKey: true }, () => absent),
  Match.when({ nullable: "undefined" }, () => undefined),
  Match.discriminators("type")(emptyByType),
  Match.orElse(() => absent)
)

/** Whether a struct can be taken out. Without its key, one with a decoding default would be saved as that default. */
export const canGo = (struct: StructNode): boolean =>
  emptyValue(struct) !== absent || (struct.optionalKey && !comesBack(struct))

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
  const empty = emptyValue(lookup(root, path, draft))
  if (empty !== absent) return change(root, draft, path, empty)
  // A row keeps its place so the following rows don't move.
  return around?.type === "array" ? change(root, draft, path, undefined) : remove(draft, path)
}

/**
 * Writes a value at `path`. `""`, `null` and `undefined` empty the field as `clear` does, unless `""` is a choice.
 * A struct, a row or a list written whole gets its missing fields, as `initDraft` gives them.
 */
export const write = (root: Node, draft: unknown, path: string, value: unknown): unknown => {
  const node = lookup(root, path, draft)
  const chosen = node?.type === "select" && node.options.some((option) => option === value)
  if (!chosen && (value === "" || value === null || value === undefined)) return clear(root, draft, path)
  return change(root, draft, path, node === undefined ? value : fill(node, value, outside))
}

/** The branch the union at `path` is on. `null` without one. */
export const tagAt = (root: Node, draft: unknown, path: string): { readonly _tag: AST.LiteralValue } | null => {
  const node = lookup(root, path, draft)
  const held = get(draft, child(path, "_tag"))
  const tag = node?.type === "union" ? node.tag?.options.find((option) => option === held) : undefined
  return tag === undefined ? null : { _tag: tag }
}

/** The draft as people read it: a date or a time that isn't one yet counts as empty. */
export const withoutPending = (draft: unknown): unknown => {
  const go = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const rows = Arr.map(value, (row: unknown) => {
        const next = go(row)
        return next === absent ? undefined : next
      })
      return sameRows(value, rows) ? value : rows
    }
    if (isPendingDate(value) || isPendingTime(value)) return absent
    if (!Predicate.isObject(value)) return value
    const next = Record.map(value, go)
    return Record.every(next, (after, key) => Object.is(after, value[key]))
      ? value
      : Record.filter(next, (after) => after !== absent)
  }
  const values = go(draft)
  return values === absent ? undefined : values
}

/** The text of a number still being typed at `path`, if there is one. */
export const pendingText = (root: Node, draft: unknown, path: string): string | undefined => {
  const node = lookup(root, path, draft)
  if (node?.type !== "number") return undefined
  const value = get(draft, path)
  return isPendingNumber(value) ? value.text : undefined
}

// Effect turns 31 February into 2 March, so the text of a date is read here first.
const prepareDate = (text: string): unknown => {
  const parts = readDate(text)
  if (dateProblem(parts) !== undefined) return pendingDate(parts)
  return hasTime(text) ? text : writeDate(parts)
}

const prepareLeaf = (meta: FieldMeta, value: unknown): unknown => {
  const bare = (inner: unknown) => {
    if (meta.type === "number" && isPendingNumber(inner)) return inner.text
    return meta.type === "date" && meta.encoded === "iso" && Predicate.isString(inner) ? prepareDate(inner) : inner
  }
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

const prepare = (node: Node, value: unknown): unknown =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      struct: (struct) => Predicate.isObject(value) ? mapFields(value, (key) => fieldOf(struct, key), prepare) : value,
      union: (union) => {
        if (!Predicate.isObject(value)) return union.leaf === undefined ? value : prepare(union.leaf, value)
        const chosen = union.branches.filter((branch) => branch.tags.some((tag) => tag === value["_tag"]))
        const branches = chosen.length > 0 ? chosen : union.branches
        return mapFields(value, (key) => branches.map((branch) => fieldOf(branch.node, key)).find(Boolean), prepare)
      },
      array: (array) => Array.isArray(value) ? mapRows(array, value, prepare) : value
    }),
    Match.orElse((leaf) => prepareLeaf(leaf, value))
  )

/**
 * What the decoder receives for a draft: numbers still being typed as their text and dates that don't exist as
 * a `PendingDate`, so the schema reports them, and secrets as the schema wants them, in a `Redacted` with its
 * label or bare.
 */
export const candidate = (root: Node, draft: unknown): unknown => prepare(root, draft)
