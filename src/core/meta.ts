import { Predicate, Result, Schema, SchemaAST as AST } from "effect"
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

interface Source {
  readonly ast: AST.AST
  /** The schema that decodes the value itself, once a `Redacted` around it is opened. */
  readonly codec: AST.AST
  readonly optionalKey: boolean
  readonly title: string | undefined
  readonly format: string | undefined
  readonly redacted: boolean
  /** The value sits inside a `Redacted` the schema expects already wrapped, so nothing in it is the field's own. */
  readonly sealed: boolean
  readonly label: string | undefined
  readonly date: boolean
}

// SAFETY: Effect declares `representation`, on declarations and filters, as `{ id, payload }`: the generic map of
// annotations doesn't carry that type. Whatever a schema of its own writes there, the readers only read properties.
export const representation = (annotated: { readonly annotations?: Schema.Annotations.Annotations | undefined }) =>
  annotated.annotations?.["representation"] as { readonly id: string; readonly payload: unknown } | undefined

export const isDeclared = (ast: AST.AST, id: string): ast is AST.Declaration =>
  AST.isDeclaration(ast) && representation(ast)?.id === id

const labelOf = (ast: AST.AST): string | undefined => {
  const payload = isDeclared(ast, "effect/schema/Redacted") ? representation(ast)?.payload : undefined
  // SAFETY: Effect writes the options of `Schema.Redacted`, `{ label }`, or `null` as the payload of its declaration.
  return (payload as { readonly label?: string } | null | undefined)?.label
}

// What is written on the key describes this field, so it wins over what is written on the value.
// SAFETY: the keys read are `title` and `format`, which Schema's annotations declare as strings.
const annotation = (key: string) => (ast: AST.AST): string | undefined =>
  (ast.context?.annotations as Readonly<Record<string, string>> | undefined)?.[key] ?? AST.resolveAt<string>(key)(ast)

/** Follows a schema down to the value a form edits: its encoded side, with `Redacted` and `suspend` opened. */
const sourceOf = (declared: AST.AST): Source => {
  let ast = declared
  let codec = declared
  let optionalKey: boolean | undefined
  let title: string | undefined
  let format: string | undefined
  let redacted = false
  let sealed = false
  let label: string | undefined
  let date = false
  while (true) {
    title ??= annotation("title")(ast)
    format ??= annotation("format")(ast)
    redacted ||= isDeclared(ast, "effect/schema/Redacted")
    label ??= labelOf(ast)
    date ||= isDeclared(ast, "effect/schema/Date")
    if (ast.encoding !== undefined) {
      ast = ast.encoding[ast.encoding.length - 1]!.to
      continue
    }
    optionalKey ??= AST.isOptional(ast)
    if (AST.isSuspend(ast)) {
      ast = ast.thunk()
    } else if (isDeclared(ast, "effect/schema/Redacted")) {
      ast = codec = ast.typeParameters[0]!
      sealed = true
    } else {
      return { ast, codec, optionalKey, title, format, redacted, sealed, label, date }
    }
  }
}

const isNullish = ({ ast }: Source) => AST.isNull(ast) || AST.isUndefined(ast)

// The members of a union, nested ones included, each with what the unions around it say about the value.
// A sealed union stays whole: its null is a value inside the secret, not an empty field.
const membersOf = (union: AST.Union, around: Source): ReadonlyArray<Source> =>
  union.types.flatMap((type) => {
    const own = sourceOf(type)
    const member: Source = {
      ...own,
      title: around.title ?? own.title,
      format: around.format ?? own.format,
      redacted: around.redacted || own.redacted,
      sealed: around.sealed || own.sealed,
      label: around.label ?? own.label,
      date: around.date || own.date
    }
    return AST.isUnion(own.ast) && !own.sealed ? membersOf(own.ast, member) : [member]
  })

const lazy = <A>(compute: () => A): () => A => {
  let cached: { readonly value: A } | undefined
  return () => (cached ??= { value: compute() }).value
}

// SAFETY: the entries are the ones of `fields` without those that are `undefined`, which is the type returned.
const defined = <A extends object>(fields: A): { [K in keyof A]?: Exclude<A[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as never

const limitsOf = (ast: AST.AST) => {
  const found: Record<string, Array<number>> = {}
  const add = (name: string, value: unknown) => {
    if (Predicate.isNumber(value)) (found[name] ??= []).push(value)
  }
  let integer = false
  const visit = (check: AST.Check<never>): void => {
    if (Predicate.isTagged(check, "FilterGroup")) return check.checks.forEach(visit)
    const known = representation(check)
    // SAFETY: a payload is JSON and `?? {}` takes away `null`: reading a key of it gives a value or `undefined`.
    const payload = (known?.payload ?? {}) as Readonly<Record<string, unknown>>
    switch (known?.id) {
      case "effect/schema/isInt":
        integer = true
        return
      case "effect/schema/isMinLength":
        return add("minLength", payload["minLength"])
      case "effect/schema/isMaxLength":
        return add("maxLength", payload["maxLength"])
      case "effect/schema/isBetweenLength":
        add("minLength", payload["minimum"])
        return add("maxLength", payload["maximum"])
      case "effect/schema/isGreaterThanOrEqualTo":
        return add("minimum", payload["minimum"])
      case "effect/schema/isLessThanOrEqualTo":
        return add("maximum", payload["maximum"])
      case "effect/schema/isGreaterThan":
        return add("exclusiveMinimum", payload["exclusiveMinimum"])
      case "effect/schema/isLessThan":
        return add("exclusiveMaximum", payload["exclusiveMaximum"])
      case "effect/schema/isBetween":
        // Here the exclusive keys are flags on the two bounds.
        add(payload["exclusiveMinimum"] === true ? "exclusiveMinimum" : "minimum", payload["minimum"])
        return add(payload["exclusiveMaximum"] === true ? "exclusiveMaximum" : "maximum", payload["maximum"])
    }
  }
  ast.checks?.forEach(visit)
  // Every check applies, so the strongest one is the limit.
  const highest = (name: string) => found[name] && Math.max(...found[name])
  const lowest = (name: string) => found[name] && Math.min(...found[name])
  return {
    integer,
    length: defined({ minLength: highest("minLength"), maxLength: lowest("maxLength") }),
    range: defined({
      minimum: highest("minimum"),
      maximum: lowest("maximum"),
      exclusiveMinimum: highest("exclusiveMinimum"),
      exclusiveMaximum: lowest("exclusiveMaximum")
    })
  }
}

const refusesEmpty = (codec: AST.AST): boolean | undefined => {
  try {
    return Result.isFailure(Schema.decodeResult(Schema.make<Schema.Codec<unknown>>(codec))(""))
  } catch {
    // The schema is asynchronous, needs a service or has a filter that throws, so it can't be asked here.
    return undefined
  }
}

const secretOf = (source: Source): Secret | undefined =>
  source.redacted ? { wrapped: source.sealed, label: source.label } : undefined

const describeLeaf = (source: Source, base: Base): FieldMeta => {
  const { ast } = source
  const leaf: Leaf = { ...base, secret: secretOf(source) }
  if (AST.isLiteral(ast)) return { ...leaf, type: "select", options: [ast.literal] }
  if (source.date && (AST.isString(ast) || AST.isDeclaration(ast))) {
    return { ...leaf, type: "date", encoded: AST.isString(ast) ? "string" : "Date" }
  }
  if (AST.isBoolean(ast)) return { ...leaf, type: "boolean" }
  if (AST.isString(ast)) {
    const { length } = limitsOf(ast)
    return {
      ...leaf,
      type: "string",
      required: base.required && (refusesEmpty(source.codec) ?? (length.minLength ?? 0) > 0),
      ...length,
      ...defined({ format: source.format })
    }
  }
  if (AST.isNumber(ast)) {
    const { integer, range } = limitsOf(ast)
    return { ...leaf, type: "number", integer, ...range }
  }
  return { ...leaf, type: "unknown" }
}

const describeStruct = (ast: AST.Objects, base: Base): StructNode => {
  // Computed on first read, so a recursive schema is described only as deep as it is used.
  const fields = lazy(() =>
    Object.fromEntries(
      ast.propertySignatures
        .filter((property) => !Predicate.isSymbol(property.name))
        .map((property) => [String(property.name), describeAst(property.type)])
    )
  )
  return {
    ...base,
    type: "struct",
    objects: ast,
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

const literalsOf = (members: ReadonlyArray<Source>): ReadonlyArray<AST.LiteralValue> =>
  members.flatMap(({ ast }) => AST.isLiteral(ast) ? [ast.literal] : [])

const tagsOf = (struct: AST.Objects): ReadonlyArray<AST.LiteralValue> => {
  const tag = struct.propertySignatures.find((property) => property.name === "_tag")
  if (tag === undefined) return []
  const source = sourceOf(tag.type)
  return literalsOf(AST.isUnion(source.ast) ? membersOf(source.ast, source) : [source])
}

const isRecord = (ast: AST.Objects) => ast.propertySignatures.length === 0 && ast.indexSignatures.length > 0

// A secret is one value, whatever it holds, and a record has no fields to name.
const structIn = ({ ast, redacted }: Source): AST.Objects | undefined =>
  AST.isObjects(ast) && !redacted && !isRecord(ast) ? ast : undefined

// Rows after a repeated part have no fixed position, so a form can't address them.
const arrayIn = ({ ast, redacted }: Source): AST.Arrays | undefined =>
  AST.isArrays(ast) && !redacted && ast.rest.length <= 1 ? ast : undefined

const describeUnion = (union: AST.Union, source: Source, outer: Base): Node => {
  const all = membersOf(union, source)
  const members = all.filter((member) => !isNullish(member))
  const nullable = source.sealed
    ? outer.nullable
    : all.some(({ ast }) => AST.isUndefined(ast))
      ? "undefined"
      : all.some(({ ast }) => AST.isNull(ast))
        ? "null"
        : false
  const [first] = members
  const base: Base = {
    ...outer,
    nullable,
    required: outer.required && nullable === false,
    // Members say the same title when there is one of them, or when it came from a union around them all.
    title: members.every(({ title }) => title === first?.title) ? first?.title : outer.title
  }
  if (first === undefined) return { ...base, type: "unknown", secret: secretOf(source) }

  const options = literalsOf(members)
  if (options.length === members.length) return { ...base, type: "select", options, secret: secretOf(first) }

  const structs = members.flatMap((member) => structIn(member) ?? [])
  if (structs.length === 0 || members.length === 1) {
    return describeSource(members.find(arrayIn) ?? first, base)
  }

  const branches = structs.map((struct): Branch => ({ tags: tagsOf(struct), node: describeStruct(struct, base) }))
  const tags = [...new Set(branches.flatMap((branch) => branch.tags))]
  const plain = members.find((member) => structIn(member) === undefined)
  // SAFETY: `plain` is no struct, and a union it may be is sealed inside a `Redacted`: its members are redacted too,
  // so `describeSource` never makes a struct or a union of them.
  return {
    ...base,
    type: "union",
    tag: tags.length === 0 ? undefined : { ...base, title: undefined, type: "select", options: tags, secret: undefined },
    branches,
    leaf: plain === undefined ? undefined : describeSource(plain, base) as Exclude<Node, StructNode | UnionNode>
  }
}

const describeSource = (source: Source, base: Base): Node => {
  if (AST.isUnion(source.ast)) return describeUnion(source.ast, source, base)
  const struct = structIn(source)
  if (struct !== undefined) return describeStruct(struct, base)
  const array = arrayIn(source)
  return array === undefined ? describeLeaf(source, base) : describeArray(array, base)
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

/** Whether the field itself, outside any `Redacted`, accepts `null` or `undefined`. */
export const acceptsNullish = (ast: AST.AST, value: null | undefined): boolean => {
  const source = sourceOf(ast)
  if (source.sealed) return false
  const members = AST.isUnion(source.ast) ? membersOf(source.ast, source) : [source]
  return members.some(({ ast }) => value === null ? AST.isNull(ast) : AST.isUndefined(ast))
}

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
        const chosen = node.branches.filter((branch) => branch.tags.some((known) => known === tag))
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
