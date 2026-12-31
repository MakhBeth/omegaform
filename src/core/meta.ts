import { Predicate, Result, Schema, SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import { get, isIndex, segments } from "./path.ts"
import {
  annotated,
  areIso,
  fieldIn,
  fieldsOf,
  filterMeta,
  isNullish,
  isSealed,
  isSecret,
  type Kind,
  kindOf,
  labelOf,
  leafTypeOf,
  literalsOf,
  membersOf,
  type Source,
  sourceOf,
  structsFor,
  tagsOf
} from "./steps.ts"

interface Base {
  /** The property as the schema declares it, before any encoding is followed. Defaults live here. */
  readonly ast: AST.AST
  readonly required: boolean
  /** What an emptied field holds. A schema that takes both reads as `"undefined"`. */
  readonly nullable: false | "null" | "undefined"
  readonly optionalKey: boolean
  readonly title: string | undefined
}

/** How a secret travels: the draft holds the text, and the decoder gets it as the schema wants it. */
export interface Secret {
  /** The schema decodes a `Redacted` (`Schema.Redacted`), not the bare value (`Schema.RedactedFromValue`). */
  readonly wrapped: boolean
  /** The label the schema checks on the `Redacted` it decodes. */
  readonly label: string | undefined
}

interface Leaf extends Base {
  readonly secret: Secret | undefined
}

export interface StringMeta extends Leaf {
  readonly type: "string"
  readonly minLength?: number
  readonly maxLength?: number
  readonly format?: string
}

export interface NumberMeta extends Leaf {
  readonly type: "number"
  readonly integer: boolean
  readonly minimum?: number
  readonly maximum?: number
  readonly exclusiveMinimum?: number
  readonly exclusiveMaximum?: number
}

export interface BooleanMeta extends Leaf {
  readonly type: "boolean"
}

export interface DateMeta extends Leaf {
  readonly type: "date"
  /** What the draft holds: the text of `Schema.DateFromString`, text with a format of its own, or a `Date` itself. */
  readonly encoded: "iso" | "string" | "Date"
}

export interface SelectMeta extends Leaf {
  readonly type: "select"
  readonly options: ReadonlyArray<AST.LiteralValue>
}

export interface UnknownMeta extends Leaf {
  readonly type: "unknown"
}

export type FieldMeta = StringMeta | NumberMeta | BooleanMeta | DateMeta | SelectMeta | UnknownMeta

export interface StructNode extends Base {
  readonly type: "struct"
  readonly fields: Readonly<Record<string, Node>>
  /** The struct the fields come from: the same at every level of a recursive schema. */
  readonly objects: AST.Objects
}

export interface ArrayNode extends Base {
  readonly type: "array"
  /** The fixed leading rows of a tuple or of a non-empty array. */
  readonly elements: ReadonlyArray<Node>
  readonly rest: Node | undefined
}

export interface Branch {
  /** Usually one. None for a struct without a literal `_tag`. */
  readonly tags: ReadonlyArray<AST.LiteralValue>
  readonly node: StructNode
}

export interface UnionNode extends Base {
  readonly type: "union"
  readonly tag: SelectMeta | undefined
  readonly branches: ReadonlyArray<Branch>
  /** The first member that isn't a struct, for a union that mixes the two. */
  readonly leaf: Exclude<Node, StructNode | UnionNode> | undefined
}

export type Node = StructNode | ArrayNode | UnionNode | FieldMeta

// SAFETY: the entries are the ones of `fields` without those that are `undefined`, which is the type returned.
const defined = <A extends object>(fields: A): { [K in keyof A]?: Exclude<A[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as never

type Bound = "minLength" | "maxLength" | "minimum" | "maximum" | "exclusiveMinimum" | "exclusiveMaximum"
type Found = readonly [name: Bound | "integer", bound: unknown]

const filterLimits = (filter: AST.Filter<never>): ReadonlyArray<Found> => {
  const { id, payload } = filterMeta(filter)
  const { exclusiveMaximum, exclusiveMinimum, maximum, minimum } = payload
  switch (id?.replace("effect/schema/is", "")) {
    case "Int":
      return [["integer", 1]]
    case "MinLength":
      return [["minLength", payload["minLength"]]]
    case "MaxLength":
      return [["maxLength", payload["maxLength"]]]
    case "BetweenLength":
      return [["minLength", minimum], ["maxLength", maximum]]
    case "GreaterThanOrEqualTo":
      return [["minimum", minimum]]
    case "LessThanOrEqualTo":
      return [["maximum", maximum]]
    case "GreaterThan":
      return [["exclusiveMinimum", exclusiveMinimum]]
    case "LessThan":
      return [["exclusiveMaximum", exclusiveMaximum]]
    case "Between":
      return [
        [exclusiveMinimum === true ? "exclusiveMinimum" : "minimum", minimum],
        [exclusiveMaximum === true ? "exclusiveMaximum" : "maximum", maximum]
      ]
    default:
      return []
  }
}

const checkLimits = (check: AST.Check<never>): ReadonlyArray<Found> =>
  Predicate.isTagged(check, "FilterGroup") ? check.checks.flatMap(checkLimits) : filterLimits(check)

const limitsOf = (ast: AST.AST) => {
  const found = (ast.checks ?? []).flatMap(checkLimits)
  // Every check applies, so the strongest one is the limit.
  const strongest = (name: Bound, select: (...values: Array<number>) => number) => {
    const bounds = found.flatMap(([limit, bound]) => limit === name && Predicate.isNumber(bound) ? [bound] : [])
    return bounds.length === 0 ? undefined : select(...bounds)
  }
  return {
    integer: found.some(([name]) => name === "integer"),
    length: defined({ minLength: strongest("minLength", Math.max), maxLength: strongest("maxLength", Math.min) }),
    range: defined({
      minimum: strongest("minimum", Math.max),
      maximum: strongest("maximum", Math.min),
      exclusiveMinimum: strongest("exclusiveMinimum", Math.max),
      exclusiveMaximum: strongest("exclusiveMaximum", Math.min)
    })
  }
}

const refusesEmpty = (codec: AST.AST, empty: "" | ReadonlyArray<never>): boolean | undefined => {
  try {
    return Result.isFailure(Schema.decodeResult(Schema.make<Schema.Codec<unknown>>(codec))(empty))
  } catch {
    // The schema is asynchronous, needs a service or has a filter that throws, so it can't be asked here.
    return undefined
  }
}

const secretOf = (source: Source): Secret | undefined =>
  isSecret(source) ? { wrapped: isSealed(source), label: labelOf(source) } : undefined

/** `leaves` are the types the value takes, and the first is the one drawn. */
const describeLeaf = (leaves: ReadonlyArray<Source>, base: Base): FieldMeta => {
  const [source] = leaves
  if (source === undefined) return { ...base, type: "unknown", secret: undefined }
  const { ast, codec } = source
  const leaf: Leaf = { ...base, secret: secretOf(source) }
  const type = leafTypeOf(source)
  switch (type) {
    case "select":
      return { ...leaf, type, options: literalsOf(leaves) }
    // Other text next to a date is the schema's to judge.
    case "date":
      return { ...leaf, type, encoded: !AST.isString(ast) ? "Date" : areIso(leaves) ? "iso" : "string" }
    case "string": {
      const { length } = limitsOf(ast)
      const required = base.required && (refusesEmpty(codec, "") ?? (length.minLength ?? 0) > 0)
      return { ...leaf, type, required, ...length, ...defined({ format: annotated(source, "format") }) }
    }
    case "number": {
      const { integer, range } = limitsOf(ast)
      return { ...leaf, type, integer, ...range }
    }
    default:
      return { ...leaf, type }
  }
}

// Called on first read, so a recursive schema is described only as deep as it is used.
const describeFields = memoize((ast: AST.Objects): StructNode["fields"] =>
  Object.fromEntries([...fieldsOf(ast)].map(([name, type]) => [name, describeAst(type)]))
)

const describeItems = memoize((ast: AST.Arrays): Pick<ArrayNode, "elements" | "rest"> => ({
  elements: ast.elements.map((element) => describeAst(element)),
  rest: ast.rest[0] === undefined ? undefined : describeAst(ast.rest[0])
}))

const describeStruct = (ast: AST.Objects, base: Base): StructNode => ({
  ...base,
  type: "struct",
  objects: ast,
  get fields() {
    return describeFields(ast)
  }
})

const describeArray = (ast: AST.Arrays, codec: AST.AST, base: Base): ArrayNode => ({
  ...base,
  type: "array",
  required: base.required && (refusesEmpty(codec, []) ?? ast.elements.length > 0),
  get elements() {
    return describeItems(ast).elements
  },
  get rest() {
    return describeItems(ast).rest
  }
})

const describePlain = ({ leaves, list }: Pick<Kind, "leaves" | "list">, base: Base): ArrayNode | FieldMeta =>
  list !== undefined && leaves[0] !== undefined
    ? describeArray(list, leaves[0].codec, base)
    : describeLeaf(leaves, base)

const titleOf = (source: Source): string | undefined => {
  const present = membersOf(source).filter((member) => !isNullish(member))
  const [first, ...others] = present.map((member) => annotated(member, "title"))
  // Members say the same title when there is one of them, or when it came from a union around them all.
  return others.every((title) => title === first) ? first : annotated(source, "title")
}

const describeAst = (ast: AST.AST): Node => {
  const kind = kindOf(ast)
  const { leaves, nothing, optional, source, structs } = kind
  const base: Base = {
    ast,
    required: !optional && nothing.length === 0,
    nullable: nothing.length === 0 ? false : nothing[0] === null ? "null" : "undefined",
    optionalKey: optional,
    title: titleOf(source)
  }
  const [struct] = structs
  if (struct === undefined) return describePlain(kind, base)
  if (kind.type === "struct") return describeStruct(struct, base)
  const branches = structs.map((struct): Branch => ({ tags: tagsOf(struct), node: describeStruct(struct, base) }))
  const tags = [...new Set(branches.flatMap((branch) => branch.tags))]
  const types = structs.flatMap((struct) => fieldIn(struct, "_tag") ?? []).map((type) => Schema.make(type))
  const tag = { ...base, ast: Schema.Union(types).ast, title: undefined, secret: undefined }
  return {
    ...base,
    type: "union",
    tag: tags.length === 0 ? undefined : { ...tag, type: "select", options: tags },
    branches,
    leaf: leaves.length === 0 ? undefined : describePlain({ ...kind, leaves: leaves.slice(0, 1) }, base)
  }
}

/** Describes what a form over `schema` edits, as a tree that follows the shape of its encoded side. */
export const describe = (schema: Schema.Top): Node => describeAst(schema.ast)

const hidesIn = memoize((ast: AST.AST): boolean => {
  const seen = new Set<AST.AST>()
  const visit = (declared: AST.AST): boolean => {
    if (seen.has(declared)) return false
    seen.add(declared)
    const source = sourceOf(declared)
    if (isSecret(source)) return true
    const { ast } = source
    if (AST.isUnion(ast)) return ast.types.some(visit)
    if (AST.isArrays(ast)) return [...ast.elements, ...ast.rest].some(visit)
    if (AST.isDeclaration(ast)) return ast.typeParameters.some(visit)
    return AST.isObjects(ast) && [...ast.propertySignatures, ...ast.indexSignatures].some(({ type }) => visit(type))
  }
  return visit(ast)
})

/** Whether a secret is anywhere in the field, also where a form has no name for it, such as in a record. */
export const hidesSecret = (field: FieldMeta): boolean => hidesIn(field.ast)

export const isLeaf = (node: Node | undefined): node is FieldMeta =>
  node !== undefined && node.type !== "struct" && node.type !== "array" && node.type !== "union"

const merge = (found: ReadonlyArray<Node>): Node | undefined => {
  const [first] = found
  return first?.type === "select" && found.every((node) => node.type === "select")
    ? { ...first, options: [...new Set(found.flatMap((node) => node.options))] }
    : first
}

/**
 * The node at `path`. Inside a union it follows the branch `draft` is on. With
 * no branch chosen it looks in all of them, and joins the options of selects.
 */
export const lookup = (root: Node, path: string, draft?: unknown): Node | undefined => {
  const go = (node: Node, value: unknown, keys: ReadonlyArray<string>): Node | undefined => {
    const [key, ...rest] = keys
    if (key === undefined) return node
    if (node.type === "struct") {
      return Object.hasOwn(node.fields, key) ? go(node.fields[key]!, get(value, key), rest) : undefined
    }
    if (node.type === "array") {
      const row = isIndex(key) ? node.elements[Number(key)] ?? node.rest : undefined
      return row && go(row, get(value, key), rest)
    }
    if (node.type !== "union") return undefined
    if (key === "_tag" && node.tag !== undefined) return rest.length === 0 ? node.tag : undefined
    const possible = structsFor(kindOf(node.ast), value)
    const branches = node.branches.filter((branch) => possible.includes(branch.node.objects))
    return merge(branches.flatMap((branch) => go(branch.node, value, keys) ?? []))
  }
  return go(root, draft, segments(path))
}
