import {
  Effect,
  Equal,
  Exit,
  Option,
  Predicate,
  Redacted,
  Result,
  Schema,
  SchemaAST as AST,
  type SchemaIssue
} from "effect"
import { memoize } from "effect/Function"
import { dateProblem, hasTime, isPendingDate, isPendingTime, pendingDate, readDate, writeDate } from "./date.ts"
import { child, get, has, parentOf, remove, segments, set } from "./path.ts"
import {
  areIso,
  fieldIn,
  fieldsOf,
  isSealed,
  isSecret,
  type Kind,
  kindAt,
  kindOf,
  labelOf,
  leafTypeOf,
  placesAt,
  placesIn,
  rowIn,
  type Source,
  structsFor,
  tagsOf,
  typeOf,
  valuesIn
} from "./steps.ts"

/** Text typed into a number field that isn't a number yet, such as `-` or `1,`. */
const PendingNumber = Schema.TaggedStruct("PendingNumber", { text: Schema.String })
export type PendingNumber = typeof PendingNumber.Type

export const pendingNumber = (text: string): PendingNumber => PendingNumber.make({ text })

export const isPendingNumber = Schema.is(PendingNumber)

/** A part of a schema, such as the schema itself or a described field. */
export interface Part {
  readonly ast: AST.AST
}

type Fields = Readonly<Record<string, unknown>>

/** What `fresh` gives a key that stays out of the draft. */
const absent: unique symbol = Symbol("absent")

type Codec = Schema.Codec<unknown, unknown>

const codecOf = (ast: AST.AST) => Schema.make<Codec>(ast)

const encoded = (codec: Codec, value: unknown): { readonly value: unknown } | undefined => {
  const exit = Schema.encodeUnknownExit(codec)(value)
  return Exit.isSuccess(exit) ? { value: exit.value } : undefined
}

const holderOf = (ast: AST.AST) => Schema.Struct({ value: codecOf(ast) })

const decodedMissing = (ast: AST.AST): { readonly value: unknown } | undefined => {
  if (!kindOf(ast).optional) return undefined
  const decoded = Schema.decodeUnknownExit(holderOf(ast))({})
  return Exit.isSuccess(decoded) && Object.hasOwn(decoded.value, "value") ? decoded.value : undefined
}

// A decoding default fills a missing key, so decoding one and encoding the result back finds it.
const decodingDefault = (ast: AST.AST): { readonly value: unknown } | undefined => {
  const decoded = decodedMissing(ast)
  if (decoded === undefined) return undefined
  const found = encoded(holderOf(ast), decoded)?.value
  if (Predicate.isObject(found) && Object.hasOwn(found, "value")) return { value: found["value"] }
  // `encodingStrategy: "omit"` drops the key. The value itself will do, when it decodes to the same one.
  if (kindOf(ast).type !== "struct") return undefined
  const again = Schema.decodeExit(holderOf(ast))(decoded)
  return Exit.isSuccess(again) && Equal.equals(again.value, decoded) ? decoded : undefined
}

/**
 * The default the schema declares for a value, on the side a form edits. One that is asynchronous or needs a
 * service ends in a failed `Exit`, and counts as none.
 */
const declaredDefault = (ast: AST.AST): { readonly value: unknown } | undefined => {
  const constructed = ast.context?.constructorDefault
  if (constructed !== undefined) {
    const exit = Effect.runSyncExit(constructed)
    const found = Exit.isSuccess(exit) ? encoded(codecOf(ast), exit.value) : undefined
    if (found !== undefined) return found
  }
  return decodingDefault(ast)
}

/** The struct whose fields `value` has. Without a `_tag`, the first one whose `_tag` the schema fills by itself. */
export const structOf = ({ structs, type }: Kind, value: Fields): AST.Objects | undefined => {
  if (type !== "union") return structs[0]
  if (Object.hasOwn(value, "_tag")) return structs.find((struct) => tagsOf(struct).some((tag) => tag === value["_tag"]))
  return structs.find((struct) => {
    const tag = fieldIn(struct, "_tag")
    return tag !== undefined && declaredDefault(tag) !== undefined
  })
}

// `building` holds the structs around the value being made. Meeting one of them again means a recursive
// schema, and the key stays out instead of growing forever.
type Building = ReadonlySet<AST.Objects>

const outside: Building = new Set()

const inside = (building: Building, struct: AST.Objects): Building => new Set([...building, struct])

/** What a field of this type holds when it is empty. */
const emptyOf = (kind: Kind): unknown => {
  // A list can be empty. A tuple or a non-empty array needs its required rows.
  if (kind.type === "array") return kind.list?.elements.length === 0 ? [] : absent
  const type = typeOf(kind)
  if (type === "boolean") return false
  return type === "string" ? "" : absent
}

/** The value a key gets when the draft doesn't have it yet. */
const fresh = (ast: AST.AST, building: Building): unknown => {
  const declared = declaredDefault(ast)
  if (declared !== undefined) return fill(ast, declared.value, building)
  const kind = kindOf(ast)
  if (kind.optional) return absent
  if (kind.nothing.length > 0) return kind.nothing[0]
  if (kind.structs.length === 0) return emptyOf(kind)
  const struct = structOf(kind, {})
  if (struct === undefined) return {}
  return building.has(struct) ? absent : complete(struct, {}, building, false)
}

/** `value` with other fields, or itself when they are the same. The ones that are `absent` go. */
const withFields = (value: Fields, entries: ReadonlyArray<readonly [name: string, field: unknown]>): Fields => {
  const held = (name: string) => Object.hasOwn(value, name) ? value[name] : absent
  const changes = entries.filter(([name, field]) => !Object.is(held(name), field))
  if (changes.length === 0) return value
  return Object.fromEntries(
    Object.entries({ ...value, ...Object.fromEntries(changes) }).filter(([, field]) => field !== absent)
  )
}

/** Gives the missing fields of a struct their initial values, and with `deep` completes the present ones too. */
const complete = (struct: AST.Objects, value: Fields, building: Building, deep: boolean): Fields => {
  const within = inside(building, struct)
  return withFields(
    value,
    [...fieldsOf(struct)].flatMap(([name, type]) => {
      if (!Object.hasOwn(value, name)) return [[name, fresh(type, within)]]
      return deep ? [[name, fill(type, value[name], within)]] : []
    })
  )
}

const mapRows = (
  list: AST.Arrays,
  rows: ReadonlyArray<unknown>,
  f: (row: AST.AST, value: unknown) => unknown
): ReadonlyArray<unknown> => {
  const next = rows.map((value, index) => {
    const row = rowIn(list, index)
    return row === undefined ? value : f(row, value)
  })
  return next.every((value, index) => Object.is(value, rows[index])) ? rows : next
}

/** Walks a value the draft already has and completes it everywhere. */
const fill = (ast: AST.AST, value: unknown, building: Building): unknown => {
  const kind = kindOf(ast)
  if (kind.structs.length > 0) {
    const struct = Predicate.isObject(value) ? structOf(kind, value) : undefined
    return struct !== undefined && Predicate.isObject(value) ? complete(struct, value, building, true) : value
  }
  if (kind.type === "array") {
    return kind.list !== undefined && Array.isArray(value)
      ? mapRows(kind.list, value, (row, item) => fill(row, item, building))
      : value
  }
  // A secret lives in the draft as the text typed: a `Redacted` from `initial` or from a default is opened.
  const [leaf] = kind.leaves
  return leaf !== undefined && isSecret(leaf) && Redacted.isRedacted(value) ? Redacted.value(value) : value
}

/**
 * The draft a form starts from: `initial` with every missing key given its initial value, at any depth.
 * A key `initial` has stays as it is, even when it holds `undefined`.
 */
export const initDraft = ({ ast }: Part, initial?: unknown): unknown => {
  if (initial !== undefined) return fill(ast, initial, outside)
  const value = fresh(ast, outside)
  return value === absent ? undefined : value
}

const isUnfinished = (value: unknown) => isPendingNumber(value) || isPendingDate(value) || isPendingTime(value)

const isFields = (value: unknown): value is Fields =>
  Predicate.isObject(value) && !Predicate.isDate(value) && !isUnfinished(value)

/** Whether what a path holds was written in a field of text. */
type WasText = (path: string) => boolean

const leafHolds = (leaf: Source, isIso: boolean, value: unknown, wasText: () => boolean): boolean => {
  switch (leafTypeOf(leaf)) {
    case "select":
      return valuesIn(leaf.ast)?.some((option) => option === value) === true
    case "number":
      return Predicate.isNumber(value) || isPendingNumber(value)
    case "boolean":
      return Predicate.isBoolean(value)
    case "string":
      // Only text gives an unfinished time. Of an unfinished date a text input shows nothing, and the submit would
      // still report it.
      return Predicate.isString(value) || isPendingTime(value) || (isPendingDate(value) && wasText())
    case "date":
      if (isPendingDate(value)) return true
      if (!AST.isString(leaf.ast)) return Predicate.isDate(value)
      return Predicate.isString(value) && (!isIso || dateProblem(readDate(value)) === undefined)
    case "unknown":
      return !isUnfinished(value)
  }
}

/** Whether the whole of `value` fits the schema. The fields it lacks don't count. */
const holds = (ast: AST.AST, value: unknown, path: string, wasText: WasText): boolean => {
  const kind = kindOf(ast)
  if (value === null || value === undefined) return kind.nothing.includes(value)
  const { leaves, list, structs, type } = kind
  if (structs.length > 0 && isFields(value)) {
    if (type === "union" && Object.keys(value).length === 0) return true
    const isTagged = Object.hasOwn(value, "_tag") && structs.some((struct) => tagsOf(struct).length > 0)
    const possible = type === "union" && isTagged ? [structOf(kind, value) ?? []].flat() : structs
    return possible.some((struct) =>
      Object.entries(value).every(([name, field]) => {
        const at = fieldIn(struct, name)
        return at === undefined || holds(at, field, child(path, name), wasText)
      })
    )
  }
  if (list !== undefined && Array.isArray(value)) {
    return value.every((item: unknown, index) => {
      const row = rowIn(list, index)
      // An empty row is one nobody has filled in.
      return row !== undefined && (item === undefined || holds(row, item, child(path, String(index)), wasText))
    })
  }
  // A form draws only the first of several types: what isn't finished yet belongs to that one.
  const isIso = areIso(leaves)
  return leaves.some((leaf, index) =>
    (index === 0 ? list === undefined : !isUnfinished(value) && leafTypeOf(leaf) !== "unknown")
    && leafHolds(leaf, isIso, value, () => wasText(path))
  )
}

/** Whether a page can draw `value` in this part, as what people wrote or as what it holds. */
export const fits = ({ ast }: Part, value: unknown): boolean => holds(ast, value, "", () => true)

/** The fields of the branch a union is now on: the ones it can't hold start again. */
const refit = (struct: AST.Objects, value: Fields, building: Building, path: string, wasText: WasText): Fields => {
  const within = inside(building, struct)
  return withFields(
    complete(struct, value, building, false),
    [...fieldsOf(struct)].flatMap(([name, type]) => {
      if (!Object.hasOwn(value, name)) return []
      const before = value[name]
      const at = child(path, name)
      const inner = isFields(before) ? structOf(kindOf(type), before) : undefined
      if (inner !== undefined && isFields(before)) return [[name, refit(inner, before, within, at, wasText)]]
      return [[name, holds(type, before, at, wasText) ? fill(type, before, within) : fresh(type, within)]]
    })
  )
}

// A struct the write brought into being gets the initial values of the fields it lacks. A union whose tag it
// changed also restarts the fields the new branch can't hold.
const settle = (root: Part, before: unknown, after: unknown, keys: ReadonlyArray<string>): unknown => {
  let draft = after
  let building = outside
  for (const [depth, key] of keys.entries()) {
    const path = keys.slice(0, depth).join(".")
    const kind = kindAt(root.ast, path, draft)
    const value = get(draft, path)
    const struct = kind !== undefined && Predicate.isObject(value) ? structOf(kind, value) : undefined
    if (kind === undefined || struct === undefined || !Predicate.isObject(value)) continue
    if (kind.type === "union" && depth === keys.length - 1 && key === "_tag") {
      const wasText = (at: string) => {
        const left = kindAt(root.ast, at, before)
        if (left !== undefined) return typeOf(left) === "string"
        // Written in a branch before that one, and only the schema can still say which.
        const inner = segments(at).slice(depth).join(".")
        return kind.structs.every((struct) =>
          placesIn(struct, inner, value).slice(0, 1).every((place) => typeOf(kindOf(place)) !== "date"))
      }
      draft = set(draft, path, refit(struct, value, building, path, wasText))
    } else if (!Predicate.isObject(get(before, path))) {
      draft = set(draft, path, complete(struct, value, building, false))
    }
    building = inside(building, struct)
  }
  return draft
}

const change = (root: Part, draft: unknown, path: string, value: unknown): unknown => {
  if (has(draft, path) && Equal.equals(get(draft, path), value)) return draft
  const next = set(draft, path, value)
  return next === draft ? draft : settle(root, draft, next, segments(path))
}

// Memoized: an outline asks at every edit, and finding the default decodes.
const comesBack = memoize((ast: AST.AST): boolean => {
  const value = decodedMissing(ast)?.value
  // `OptionFromOptionalKey` decodes a missing key as `None`: nothing came back.
  return value !== undefined && value !== null && !(Option.isOption(value) && Option.isNone(value))
})

const listsEmpty = ({ leaves, type }: Kind) => type === "leaf" && leaves.some(({ ast }) => valuesIn(ast)?.includes(""))

// Clearing an optional nullable key explicitly writes null. A fresh draft omits it.
const emptyValue = (ast: AST.AST): unknown => {
  const kind = kindOf(ast)
  const { list, nothing, optional, type } = kind
  // Without its key, a struct or a list with a decoding default would be saved as that default.
  if (type === "struct" && nothing.length > 1 && comesBack(ast)) return null
  if (type === "array" && list?.rest.length !== 0 && nothing[0] !== null && comesBack(ast)) return []
  if (nothing[0] === null) return null
  if (optional) return absent
  return nothing.length > 0 ? undefined : emptyOf(kind)
}

/** Whether an emptied field holds an empty text. */
export const emptiesToText = ({ ast }: Part): boolean => emptyValue(ast) === ""

/** Whether a struct can be taken out. Without its key, one with a decoding default would be saved as that default. */
export const canGo = ({ ast }: Part): boolean =>
  emptyValue(ast) !== absent || (kindOf(ast).optional && !comesBack(ast))

type Cost = readonly [all: number, ofKind: number]

const isLess = ([all, ofKind]: Cost, than: Cost) => all < than[0] || (all === than[0] && ofKind < than[1])

/** How much a schema has against a value, and how much of that is about its kind and not a check it fails. */
const costOf = (issue: SchemaIssue.Issue): Cost => {
  if (Predicate.isTagged(issue, "Composite")) {
    const costs = issue.issues.map(costOf)
    return [costs.reduce((sum, [all]) => sum + all, 0), costs.reduce((sum, [, ofKind]) => sum + ofKind, 0)]
  }
  if (Predicate.isTagged(issue, "AnyOf") && issue.issues.length > 0) {
    return issue.issues.map(costOf).reduce((least, cost) => isLess(cost, least) ? cost : least)
  }
  if ("issue" in issue) return costOf(issue.issue)
  return [1, Predicate.isTagged(issue, "InvalidValue") || Predicate.isTagged(issue, "Forbidden") ? 0 : 1]
}

/** The first draft the schema takes, or else the one it has the least against. */
const best = (root: Part, drafts: ReadonlyArray<unknown>): unknown => {
  const decode = Schema.decodeUnknownResult(codecOf(root.ast))
  let found: { readonly draft: unknown; readonly cost: Cost } | undefined
  for (const draft of drafts) {
    try {
      const result = decode(candidate(root, draft), { errors: "all" })
      if (Result.isSuccess(result)) return draft
      const cost = costOf(result.failure.issue)
      if (found === undefined || isLess(cost, found.cost)) found = { draft, cost }
    } catch {
      // The schema is asynchronous, needs a service or has a filter that throws, so it can't be asked here.
      return drafts[0]
    }
  }
  return found?.draft
}

/** What an emptied field may hold: one value, unless branches that `draft` may be on say it in different ways. */
const emptyValuesAt = (root: Part, draft: unknown, path: string, isChoice: boolean): ReadonlyArray<unknown> => {
  const places = placesAt(root.ast, path, draft)
  // Somebody chose the empty option, so that is what the schema hears first.
  const chosen = isChoice && places.some((ast) => listsEmpty(kindOf(ast))) ? [""] : []
  const values = [...chosen, ...places.filter((ast) => !isChoice || !listsEmpty(kindOf(ast))).map(emptyValue)]
  return values.filter((value, index) => values.findIndex((other) => Equal.equals(other, value)) === index)
}

const empty = (root: Part, draft: unknown, path: string, isChoice: boolean): unknown => {
  const parent = parentOf(path)
  const around = path === "" ? undefined : kindAt(root.ast, parent, draft)
  const values = emptyValuesAt(root, draft, path, isChoice)
  const canBeEmpty = around?.type === "union" && (around.nothing.length > 0 || around.optional)
  const isTag = path === child(parent, "_tag") && !(isChoice && values.includes(""))
  if (canBeEmpty && isTag) return empty(root, draft, parent, false)
  const [first, ...others] = (values.length === 0 ? [absent] : values).map((value) => {
    if (value !== absent) return change(root, draft, path, value)
    // A row keeps its place so the following rows don't move.
    return around?.type === "array" ? change(root, draft, path, undefined) : remove(draft, path)
  })
  return others.length === 0 ? first : best(root, [first, ...others])
}

/**
 * Empties a field: `null` when the schema takes it, no key when it is optional, `undefined` when the schema
 * takes it, else an empty value. Emptying the tag of a union that may be empty empties the union. Where branches of a
 * union say it in different ways, the schema decides: the first way it accepts.
 */
export const clear = (root: Part, draft: unknown, path: string): unknown => empty(root, draft, path, false)

/**
 * Writes a value at `path`. `""`, `null` and `undefined` empty the field as `clear` does, unless `""` is a choice.
 * A struct, a row or a list written whole gets its missing fields, as `initDraft` gives them.
 */
export const write = (root: Part, draft: unknown, path: string, value: unknown): unknown => {
  if (isNothing(value)) return empty(root, draft, path, value === "")
  const [place] = placesAt(root.ast, path, draft)
  return change(root, draft, path, place === undefined ? value : fill(place, value, outside))
}

const isNothing = (value: unknown) => value === "" || value === null || value === undefined

/**
 * Says again that the fields at `paths` are empty, where only the rest of the draft can tell how: an edit elsewhere may
 * have put a union on another branch. `unclear` are the paths where that is still so.
 */
export const emptyAgain = (
  root: Part,
  draft: unknown,
  paths: ReadonlyArray<string>
): { readonly draft: unknown; readonly unclear: ReadonlyArray<string> } => {
  const unclear = paths.filter((path) =>
    path !== "" && isNothing(get(draft, path)) && Predicate.isObjectOrArray(get(draft, parentOf(path)))
    && emptyValuesAt(root, draft, path, get(draft, path) === "").length > 1
  )
  return {
    draft: unclear.reduce((made, path) => empty(root, made, path, get(made, path) === ""), draft),
    unclear
  }
}

/** The branch the union at `path` is on. `null` without one. */
export const tagAt = (root: Part, draft: unknown, path: string): { readonly _tag: AST.LiteralValue } | null => {
  const kind = kindAt(root.ast, path, draft)
  const held = get(draft, child(path, "_tag"))
  const tag = kind?.type === "union" ? kind.structs.flatMap(tagsOf).find((known) => known === held) : undefined
  return tag === undefined ? null : { _tag: tag }
}

/** The draft as people read it: a date or a time that isn't one yet counts as empty. */
export const withoutPending = (draft: unknown): unknown => {
  const go = (value: unknown): unknown => {
    if (isPendingDate(value) || isPendingTime(value)) return absent
    if (Array.isArray(value)) {
      const rows = value.map((row: unknown) => {
        const next = go(row)
        return next === absent ? undefined : next
      })
      return rows.every((row, index) => Object.is(row, value[index])) ? value : rows
    }
    return Predicate.isObject(value)
      ? withFields(value, Object.entries(value).map(([name, field]) => [name, go(field)]))
      : value
  }
  const values = go(draft)
  return values === absent ? undefined : values
}

/** The text of a number still being typed at `path`, if there is one. */
export const pendingText = (root: Part, draft: unknown, path: string): string | undefined => {
  const kind = kindAt(root.ast, path, draft)
  const value = get(draft, path)
  return kind !== undefined && typeOf(kind) === "number" && isPendingNumber(value) ? value.text : undefined
}

// Effect turns 31 February into 2 March, so the text of a date is read here first.
const prepareDate = (text: string): unknown => {
  const parts = readDate(text)
  if (dateProblem(parts) !== undefined) return pendingDate(parts)
  return hasTime(text) ? text : writeDate(parts)
}

const prepareLeaf = ({ leaves, nothing }: Kind, leaf: Source, value: unknown): unknown => {
  const type = leafTypeOf(leaf)
  const bare = (inner: unknown) => {
    if (type === "number" && isPendingNumber(inner)) return inner.text
    const isDate = type === "date" && Predicate.isString(inner) && AST.isString(leaf.ast) && areIso(leaves)
    return isDate ? prepareDate(inner) : inner
  }
  if (!isSecret(leaf)) return bare(value)
  // `null` or `undefined` the field itself takes stays out of the `Redacted`; one only the inside takes goes in.
  if ((value === null || value === undefined) && nothing.includes(value)) return value
  const before = Redacted.isRedacted(value) ? Redacted.value(value) : value
  const inner = bare(before)
  if (!isSealed(leaf)) return inner
  // The schema wants a `Redacted` with its own label, and the draft holds the text.
  const label = labelOf(leaf)
  return Redacted.isRedacted(value) && Object.is(before, inner) && value.label === label
    ? value
    : Redacted.make(inner, { label })
}

const prepare = (ast: AST.AST, value: unknown): unknown => {
  const kind = kindOf(ast)
  const { leaves: [leaf], list, structs } = kind
  if (structs.length > 0 && Predicate.isObject(value)) {
    const possible = structsFor(kind, value)
    return withFields(
      value,
      Object.entries(value).flatMap(([name, field]) => {
        const [type] = possible.flatMap((struct) => fieldIn(struct, name) ?? [])
        return type === undefined ? [] : [[name, prepare(type, field)]]
      })
    )
  }
  if (list !== undefined) return Array.isArray(value) ? mapRows(list, value, prepare) : value
  return leaf === undefined ? value : prepareLeaf(kind, leaf, value)
}

/**
 * What the decoder receives for a draft: numbers still being typed as their text and dates that don't exist as
 * a `PendingDate`, so the schema reports them, and secrets as the schema wants them, in a `Redacted` with its
 * label or bare.
 */
export const candidate = ({ ast }: Part, draft: unknown): unknown => prepare(ast, draft)
