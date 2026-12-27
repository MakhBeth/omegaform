import {
  Array as Arr,
  Exit,
  Match,
  pipe,
  Predicate,
  Result,
  Schema,
  SchemaAST as AST,
  SchemaGetter,
  SchemaTransformation
} from "effect"
import { memoize } from "effect/Function"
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
  /** The text is the one of `Schema.DateFromString`. `undefined` while no encoding was followed. */
  readonly iso: boolean | undefined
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

/** Whether the text of a date goes through a decoding step as it is. */
const passesTextOn = ({ transformation }: AST.Link): boolean => {
  if (!SchemaTransformation.isTransformation(transformation)) return false
  return Match.value(transformation.decode).pipe(
    Match.tags({
      Passthrough: () => true,
      // The one of Effect's defaults.
      TransformOptionalEffect: (decode) => {
        const sample = "2024-02-31"
        const encode = SchemaGetter.passthrough()
        const step = Schema.Unknown.pipe(Schema.decodeTo(Schema.Unknown, { decode, encode }))
        const exit = Schema.decodeExit(Schema.make<Schema.Codec<unknown>>(step.ast))(sample)
        return Exit.isSuccess(exit) && exit.value === sample
      }
    }),
    Match.orElse(() => false)
  )
}

const allIso = (members: ReadonlyArray<Source>): boolean =>
  pipe(
    Arr.filter(members, (member) => !isNullish(member)),
    (present) => present.length > 0 && present.every(({ iso }) => iso === true)
  )

const isIso = (ast: AST.AST): boolean => {
  const source = sourceOf(ast)
  return allIso(AST.isUnion(source.ast) ? membersOf(source.ast, source) : [source])
}

const isIsoEncoding = (ast: AST.AST, links: AST.Encoding): boolean => {
  const start = links.findLastIndex(({ transformation }) => transformation === SchemaTransformation.dateFromString)
  if (start >= 0) return links.slice(start + 1).every(passesTextOn)
  // A default around a union leaves its members on the decoded side.
  return AST.isUnion(ast) && ast.types.some(isIso)
    && ast.types.every((type) => isNullish(sourceOf(type)) || isIso(type))
    && links.every(passesTextOn)
}

interface Followed extends Omit<Source, "ast" | "optionalKey"> {
  readonly optionalKey: boolean | undefined
}

const follow = (ast: AST.AST, before: Followed): Source => {
  const seen: Followed = {
    ...before,
    title: before.title ?? annotation("title")(ast),
    format: before.format ?? annotation("format")(ast),
    redacted: before.redacted || isDeclared(ast, "effect/schema/Redacted"),
    label: before.label ?? labelOf(ast),
    date: before.date || isDeclared(ast, "effect/schema/Date")
  }
  if (ast.encoding !== undefined) {
    const iso = isIsoEncoding(ast, ast.encoding)
    return follow(ast.encoding[ast.encoding.length - 1]!.to, { ...seen, iso, date: seen.date || iso })
  }
  const optionalKey = seen.optionalKey ?? AST.isOptional(ast)
  if (AST.isSuspend(ast)) return follow(ast.thunk(), { ...seen, optionalKey })
  if (isDeclared(ast, "effect/schema/Redacted")) {
    const codec = ast.typeParameters[0]!
    return follow(codec, { ...seen, optionalKey, codec, sealed: true })
  }
  return { ...seen, ast, optionalKey }
}

/** Follows a schema down to the value a form edits: its encoded side, with `Redacted` and `suspend` opened. */
const sourceOf = (declared: AST.AST): Source =>
  follow(declared, {
    codec: declared,
    optionalKey: undefined,
    title: undefined,
    format: undefined,
    redacted: false,
    sealed: false,
    label: undefined,
    date: false,
    iso: undefined
  })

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
      date: around.date || own.date,
      iso: own.iso ?? around.iso
    }
    return AST.isUnion(own.ast) && !own.sealed ? membersOf(own.ast, member) : [member]
  })

// SAFETY: the entries are the ones of `fields` without those that are `undefined`, which is the type returned.
const defined = <A extends object>(fields: A): { [K in keyof A]?: Exclude<A[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as never

export const filterMeta = (filter: AST.Filter<never>) => {
  const known = representation(filter)
  const payload: Readonly<Record<string, unknown>> = Predicate.isObject(known?.payload) ? known.payload : {}
  return { id: known?.id, payload }
}

type Bound = "minLength" | "maxLength" | "minimum" | "maximum" | "exclusiveMinimum" | "exclusiveMaximum"
type Limits = Partial<Readonly<Record<Bound, unknown>>> & { readonly integer?: boolean }

const filterLimits = (filter: AST.Filter<never>): Limits => {
  const { id, payload } = filterMeta(filter)
  return Match.value(id).pipe(
    Match.when("effect/schema/isInt", () => ({ integer: true })),
    Match.when("effect/schema/isMinLength", () => ({ minLength: payload["minLength"] })),
    Match.when("effect/schema/isMaxLength", () => ({ maxLength: payload["maxLength"] })),
    Match.when("effect/schema/isBetweenLength", () => ({ minLength: payload["minimum"], maxLength: payload["maximum"] })),
    Match.when("effect/schema/isGreaterThanOrEqualTo", () => ({ minimum: payload["minimum"] })),
    Match.when("effect/schema/isLessThanOrEqualTo", () => ({ maximum: payload["maximum"] })),
    Match.when("effect/schema/isGreaterThan", () => ({ exclusiveMinimum: payload["exclusiveMinimum"] })),
    Match.when("effect/schema/isLessThan", () => ({ exclusiveMaximum: payload["exclusiveMaximum"] })),
    Match.when("effect/schema/isBetween", () => ({
      [payload["exclusiveMinimum"] === true ? "exclusiveMinimum" : "minimum"]: payload["minimum"],
      [payload["exclusiveMaximum"] === true ? "exclusiveMaximum" : "maximum"]: payload["maximum"]
    })),
    Match.orElse(() => ({}))
  )
}

const checkLimits = (check: AST.Check<never>): ReadonlyArray<Limits> =>
  Match.value(check).pipe(
    Match.tagsExhaustive({
      Filter: (filter) => [filterLimits(filter)],
      FilterGroup: (group) => Arr.flatMap(group.checks, checkLimits)
    })
  )

const limitsOf = (ast: AST.AST) => {
  const found = Arr.flatMap(ast.checks ?? [], checkLimits)
  // Every check applies, so the strongest one is the limit.
  const strongest = (name: Bound, select: (...values: Array<number>) => number) =>
    pipe(
      found,
      Arr.map((limits) => limits[name]),
      Arr.filter(Predicate.isNumber),
      Arr.match({ onEmpty: () => undefined, onNonEmpty: (values) => select(...values) })
    )
  const highest = (name: Bound) => strongest(name, Math.max)
  const lowest = (name: Bound) => strongest(name, Math.min)
  return {
    integer: found.some((limits) => limits.integer),
    length: defined({ minLength: highest("minLength"), maxLength: lowest("maxLength") }),
    range: defined({
      minimum: highest("minimum"),
      maximum: lowest("maximum"),
      exclusiveMinimum: highest("exclusiveMinimum"),
      exclusiveMaximum: lowest("exclusiveMaximum")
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
  source.redacted ? { wrapped: source.sealed, label: source.label } : undefined

const describeLeaf = (source: Source, base: Base): FieldMeta => {
  const { ast } = source
  const leaf: Leaf = { ...base, secret: secretOf(source) }
  const options = valuesIn(ast)
  if (options !== undefined) return { ...leaf, type: "select", options }
  if (source.date && (AST.isString(ast) || AST.isDeclaration(ast))) {
    return { ...leaf, type: "date", encoded: AST.isString(ast) ? source.iso === true ? "iso" : "string" : "Date" }
  }
  if (AST.isBoolean(ast)) return { ...leaf, type: "boolean" }
  if (AST.isString(ast)) {
    const { length } = limitsOf(ast)
    return {
      ...leaf,
      type: "string",
      required: base.required && (refusesEmpty(source.codec, "") ?? (length.minLength ?? 0) > 0),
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

// Called on first read, so a recursive schema is described only as deep as it is used.
const fieldsOf = memoize((ast: AST.Objects): StructNode["fields"] =>
  Object.fromEntries(
    ast.propertySignatures
      .filter((property) => !Predicate.isSymbol(property.name))
      .map((property) => [String(property.name), describeAst(property.type)])
  )
)

const itemsOf = memoize((ast: AST.Arrays): Pick<ArrayNode, "elements" | "rest"> => ({
  elements: ast.elements.map((element) => describeAst(element)),
  rest: ast.rest[0] === undefined ? undefined : describeAst(ast.rest[0])
}))

const describeStruct = (ast: AST.Objects, base: Base): StructNode => ({
  ...base,
  type: "struct",
  objects: ast,
  get fields() {
    return fieldsOf(ast)
  }
})

const describeArray = (ast: AST.Arrays, codec: AST.AST, base: Base): ArrayNode => ({
  ...base,
  type: "array",
  required: base.required && (refusesEmpty(codec, []) ?? ast.elements.length > 0),
  get elements() {
    return itemsOf(ast).elements
  },
  get rest() {
    return itemsOf(ast).rest
  }
})

const valuesIn = (ast: AST.AST): ReadonlyArray<AST.LiteralValue> | undefined =>
  AST.isLiteral(ast) ? [ast.literal] : AST.isEnum(ast) ? ast.enums.map(([, value]) => value) : undefined

const literalsOf = (members: ReadonlyArray<Source>): ReadonlyArray<AST.LiteralValue> =>
  members.flatMap(({ ast }) => valuesIn(ast) ?? [])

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
  if (members.every(({ ast }) => valuesIn(ast) !== undefined)) return { ...base, type: "select", options, secret: secretOf(first) }

  const structs = members.flatMap((member) => structIn(member) ?? [])
  if (structs.length === 0 || members.length === 1) {
    const drawn = members.find(arrayIn) ?? members.find(({ ast }) => !AST.isLiteral(ast)) ?? first
    // Other text next to a date is the schema's to judge.
    return describeSource({ ...drawn, iso: allIso(members) }, base)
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
  return array === undefined ? describeLeaf(source, base) : describeArray(array, source.codec, base)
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

/** Every type of a field that takes several, such as text or a number: a form draws only one of them. */
export const typesOf = (field: FieldMeta): ReadonlyArray<FieldMeta> => {
  const source = sourceOf(field.ast)
  return AST.isUnion(source.ast) ? membersOf(source.ast, source).map((member) => describeLeaf(member, field)) : []
}

/** Whether the field, or a member of its union, is a secret. */
export const holdsSecret = (ast: AST.AST): boolean => {
  const source = sourceOf(ast)
  return source.redacted || (AST.isUnion(source.ast) && membersOf(source.ast, source).some(({ redacted }) => redacted))
}

const hidesIn = memoize((ast: AST.AST): boolean => {
  const seen = new Set<AST.AST>()
  const visit = (declared: AST.AST): boolean => {
    if (seen.has(declared)) return false
    seen.add(declared)
    const { ast, redacted } = sourceOf(declared)
    if (redacted) return true
    if (AST.isUnion(ast)) return ast.types.some(visit)
    if (AST.isArrays(ast)) return [...ast.elements, ...ast.rest].some(visit)
    if (AST.isDeclaration(ast)) return ast.typeParameters.some(visit)
    return AST.isObjects(ast) && [...ast.propertySignatures, ...ast.indexSignatures].some(({ type }) => visit(type))
  }
  return visit(ast)
})

/** Whether a secret is anywhere in the field, also where a form has no name for it, such as in a record. */
export const hidesSecret = (field: FieldMeta): boolean =>
  // The `_tag` of a union has the whole union as its `ast`, with the secrets of every branch.
  field.type === "select" ? field.secret !== undefined : hidesIn(field.ast)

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
    return Match.value(node).pipe(
      Match.discriminators("type")({
        struct: ({ fields }) => Object.hasOwn(fields, key) ? go(fields[key]!, get(value, key), rest) : undefined,
        array: (array) => {
          const row = isIndex(key) ? array.elements[Number(key)] ?? array.rest : undefined
          return row && go(row, get(value, key), rest)
        },
        union: (union) => {
          if (key === "_tag" && union.tag !== undefined) return rest.length === 0 ? union.tag : undefined
          const tag = get(value, "_tag")
          const chosen = union.branches.filter((branch) => branch.tags.some((known) => known === tag))
          return merge(
            (chosen.length > 0 ? chosen : union.branches)
              .flatMap((branch) => go(branch.node, value, keys) ?? [])
          )
        }
      }),
      Match.orElse(() => undefined)
    )
  }
  return go(root, draft, segments(path))
}
