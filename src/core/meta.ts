import { type Schema, SchemaAST as AST } from "effect"
import { get, isIndex, segments } from "./path.ts"

interface Base {
  /** The property as the schema declares it, before any encoding is followed. Defaults live here. */
  readonly ast: AST.AST
  readonly required: boolean
  /** What an emptied field holds. A schema that takes both reads as `"undefined"`. */
  readonly nullable: false | "null" | "undefined"
  readonly optionalKey: boolean
  readonly title: string | undefined
}

interface Leaf extends Base {
  readonly redacted: boolean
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
  /** What the draft holds: the text of an encoded date, or a `Date` itself. */
  readonly encoded: "string" | "Date"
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
}

export interface ArrayNode extends Base {
  readonly type: "array"
  /** The fixed leading rows of a tuple or of a non-empty array. */
  readonly elements: ReadonlyArray<Node>
  readonly rest: Node | undefined
}

export interface Branch {
  readonly tag: AST.LiteralValue | undefined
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

interface Source {
  readonly ast: AST.AST
  readonly optionalKey: boolean
  readonly title: string | undefined
  readonly redacted: boolean
  readonly date: boolean
}

const representation = (annotated: { readonly annotations?: Schema.Annotations.Annotations | undefined }) =>
  annotated.annotations?.["representation"] as { readonly id: string; readonly payload: unknown } | undefined

const isDeclared = (ast: AST.AST, id: string): ast is AST.Declaration =>
  AST.isDeclaration(ast) && representation(ast)?.id === id

/** Follows a schema down to the value a form edits: its encoded side, with `Redacted` and `suspend` opened. */
const sourceOf = (declared: AST.AST): Source => {
  let ast = declared
  let optionalKey: boolean | undefined
  let title: string | undefined
  let redacted = false
  let date = false
  while (true) {
    title ??= AST.resolveTitle(ast)
    redacted ||= isDeclared(ast, "effect/schema/Redacted")
    date ||= isDeclared(ast, "effect/schema/Date")
    if (ast.encoding !== undefined) {
      ast = ast.encoding[ast.encoding.length - 1]!.to
      continue
    }
    optionalKey ??= AST.isOptional(ast)
    if (AST.isSuspend(ast)) {
      ast = ast.thunk()
    } else if (isDeclared(ast, "effect/schema/Redacted")) {
      ast = ast.typeParameters[0]!
    } else {
      return { ast, optionalKey, title, redacted, date }
    }
  }
}

const isNullish = (ast: AST.AST) => AST.isNull(ast) || AST.isUndefined(ast)

// Members come back as declared, since following one drops that it was redacted or a date.
const membersOf = (declared: AST.AST): ReadonlyArray<AST.AST> => {
  const { ast } = sourceOf(declared)
  return AST.isUnion(ast) ? ast.types.flatMap(membersOf) : [declared]
}

const lazy = <A>(compute: () => A): () => A => {
  let cached: { readonly value: A } | undefined
  return () => (cached ??= { value: compute() }).value
}

const checksOf = (ast: AST.AST): ReadonlyMap<string, Readonly<Record<string, number>>> => {
  const checks = new Map<string, Readonly<Record<string, number>>>()
  const visit = (check: AST.Check<never>): void => {
    if (check._tag === "FilterGroup") return check.checks.forEach(visit)
    const found = representation(check)
    if (found !== undefined) {
      checks.set(found.id.replace("effect/schema/", ""), (found.payload ?? {}) as Readonly<Record<string, number>>)
    }
  }
  ast.checks?.forEach(visit)
  return checks
}

const defined = <A extends object>(fields: A): { [K in keyof A]?: Exclude<A[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as never

const describeLeaf = (source: Source, base: Base): FieldMeta => {
  const { ast } = source
  const leaf: Leaf = { ...base, redacted: source.redacted }
  if (AST.isLiteral(ast)) return { ...leaf, type: "select", options: [ast.literal] }
  if (source.date && (AST.isString(ast) || AST.isDeclaration(ast))) {
    return { ...leaf, type: "date", encoded: AST.isString(ast) ? "string" : "Date" }
  }
  if (AST.isBoolean(ast)) return { ...leaf, type: "boolean" }
  if (AST.isString(ast)) {
    const checks = checksOf(ast)
    const minLength = checks.get("isMinLength")?.["minLength"] ?? checks.get("isBetweenLength")?.["minimum"]
    return {
      ...leaf,
      type: "string",
      // The schema takes an empty string unless it asks for a length.
      required: base.required && minLength !== undefined && minLength > 0,
      ...defined({
        minLength,
        maxLength: checks.get("isMaxLength")?.["maxLength"] ?? checks.get("isBetweenLength")?.["maximum"],
        format: AST.resolveAt<string>("format")(ast)
      })
    }
  }
  if (AST.isNumber(ast)) {
    const checks = checksOf(ast)
    const between = checks.get("isBetween")
    return {
      ...leaf,
      type: "number",
      integer: checks.has("isInt"),
      ...defined({
        minimum: checks.get("isGreaterThanOrEqualTo")?.["minimum"] ?? between?.["minimum"],
        maximum: checks.get("isLessThanOrEqualTo")?.["maximum"] ?? between?.["maximum"],
        exclusiveMinimum: checks.get("isGreaterThan")?.["exclusiveMinimum"],
        exclusiveMaximum: checks.get("isLessThan")?.["exclusiveMaximum"]
      })
    }
  }
  return { ...leaf, type: "unknown" }
}

const describeStruct = (ast: AST.Objects, base: Base): StructNode => {
  // Computed on first read, so a recursive schema is described only as deep as it is used.
  const fields = lazy(() =>
    Object.fromEntries(
      ast.propertySignatures
        .filter((property) => typeof property.name !== "symbol")
        .map((property) => [String(property.name), describeAst(property.type)])
    )
  )
  return {
    ...base,
    type: "struct",
    get fields() {
      return fields()
    }
  }
}

const describeArray = (ast: AST.Arrays, base: Base): ArrayNode => {
  const elements = lazy(() => ast.elements.map(describeAst))
  const rest = lazy(() => ast.rest[0] === undefined ? undefined : describeAst(ast.rest[0]))
  return {
    ...base,
    type: "array",
    get elements() {
      return elements()
    },
    get rest() {
      return rest()
    }
  }
}

const literalsOf = (members: ReadonlyArray<AST.AST>): ReadonlyArray<AST.LiteralValue> | undefined => {
  const literals = members.map((member) => sourceOf(member).ast)
  return literals.length > 0 && literals.every(AST.isLiteral) ? literals.map((ast) => ast.literal) : undefined
}

const tagOf = (struct: AST.Objects): AST.LiteralValue | undefined => {
  const tag = struct.propertySignatures.find((property) => property.name === "_tag")
  const literals = tag === undefined ? undefined : literalsOf(membersOf(tag.type))
  return literals?.length === 1 ? literals[0] : undefined
}

const describeUnion = (source: Source, outer: Base): Node => {
  const all = (source.ast as AST.Union).types.flatMap(membersOf)
  const members = all.filter((member) => !isNullish(sourceOf(member).ast))
  const nullable = all.some((member) => AST.isUndefined(sourceOf(member).ast))
    ? "undefined"
    : all.some((member) => AST.isNull(sourceOf(member).ast))
    ? "null"
    : false
  const base: Base = { ...outer, nullable, required: outer.required && nullable === false }

  const options = literalsOf(members)
  if (options !== undefined) return { ...base, type: "select", options, redacted: source.redacted }

  const first = members[0]
  if (first === undefined) return { ...base, type: "unknown", redacted: source.redacted }

  const structs = members.map((member) => sourceOf(member).ast).filter(AST.isObjects)
  if (structs.length === 0 || members.length === 1) {
    const chosen = members.find((member) => AST.isArrays(sourceOf(member).ast)) ?? first
    const inner = sourceOf(chosen)
    return describeSource({ ...inner, redacted: inner.redacted || source.redacted }, {
      ...base,
      title: base.title ?? inner.title
    })
  }

  const branches = structs.map((struct): Branch => ({
    tag: tagOf(struct),
    node: describeStruct(struct, { ...base, nullable: false, required: true })
  }))
  const tags = [...new Set(branches.flatMap(({ tag }) => tag === undefined ? [] : [tag]))]
  const plain = members.find((member) => !AST.isObjects(sourceOf(member).ast))
  return {
    ...base,
    type: "union",
    tag: tags.length === 0 ? undefined : { ...base, title: undefined, type: "select", options: tags, redacted: false },
    branches,
    leaf: plain === undefined ? undefined : describeSource(sourceOf(plain), base) as Exclude<Node, StructNode | UnionNode>
  }
}

const describeSource = (source: Source, base: Base): Node => {
  if (AST.isUnion(source.ast)) return describeUnion(source, base)
  if (AST.isObjects(source.ast)) return describeStruct(source.ast, base)
  if (AST.isArrays(source.ast)) return describeArray(source.ast, base)
  return describeLeaf(source, base)
}

const describeAst = (ast: AST.AST): Node => {
  const source = sourceOf(ast)
  return describeSource(source, {
    ast,
    required: !source.optionalKey,
    nullable: false,
    optionalKey: source.optionalKey,
    title: source.title
  })
}

/** Describes what a form over `schema` edits, as a tree that follows the shape of its encoded side. */
export const describe = (schema: Schema.Top): Node => describeAst(schema.ast)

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
    switch (node.type) {
      case "struct":
        return Object.hasOwn(node.fields, key) ? go(node.fields[key]!, get(value, key), rest) : undefined
      case "array": {
        const row = isIndex(key) ? node.elements[Number(key)] ?? node.rest : undefined
        return row && go(row, get(value, key), rest)
      }
      case "union": {
        if (key === "_tag" && node.tag !== undefined) return rest.length === 0 ? node.tag : undefined
        const tag = get(value, "_tag")
        const chosen = node.branches.filter((branch) => branch.tag !== undefined && branch.tag === tag)
        return merge(
          (chosen.length > 0 ? chosen : node.branches)
            .flatMap((branch) => go(branch.node, value, keys) ?? [])
        )
      }
      default:
        return undefined
    }
  }
  return go(root, draft, segments(path))
}
