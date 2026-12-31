/** What a form reads of a schema: one way through it, for every module. */
import { Predicate, Result, Schema, SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import { get, isIndex, segments } from "../path.ts"

/** What a value takes when it is one, followed down to the side a form edits. */
export interface Kind {
  /** From the property as declared to the value a form edits. */
  readonly steps: ReadonlyArray<AST.AST>
  readonly optional: boolean
  /** Which of the two it takes. The first is what an emptied field holds. */
  readonly nothing: ReadonlyArray<null | undefined>
  readonly structs: ReadonlyArray<AST.Objects>
  readonly list: AST.Arrays | undefined
  /** Everything else, each with its own steps. */
  readonly leaves: ReadonlyArray<ReadonlyArray<AST.AST>>
  readonly isUnion: boolean
}

type Steps = readonly [AST.AST, ...ReadonlyArray<AST.AST>]

const stepsOf = (ast: AST.AST): Steps => {
  const next = ast.encoding !== undefined
    ? ast.encoding.at(-1)?.to
    : AST.isSuspend(ast) ? ast.thunk() : undefined
  return next === undefined ? [ast] : [ast, ...stepsOf(next)]
}

export const endOf = (steps: ReadonlyArray<AST.AST>): AST.AST => steps.at(-1) ?? AST.never

export const membersOf = (steps: ReadonlyArray<AST.AST>): ReadonlyArray<ReadonlyArray<AST.AST>> => {
  const end = endOf(steps)
  return AST.isUnion(end) ? end.types.flatMap((type) => membersOf([...steps, ...stepsOf(type)])) : [steps]
}

const isStruct = (ast: AST.AST): ast is AST.Objects =>
  AST.isObjects(ast) && (ast.propertySignatures.length > 0 || ast.indexSignatures.length === 0)

// Rows after a repeated part have no fixed position, so a form can't address them.
const isList = (ast: AST.AST): ast is AST.Arrays => AST.isArrays(ast) && ast.rest.length <= 1

export const kindOf = memoize((declared: AST.AST): Kind => {
  const steps = stepsOf(declared)
  const members = membersOf(steps)
  const ends = members.map(endOf)
  const present = members.filter((member) => !AST.isNull(endOf(member)) && !AST.isUndefined(endOf(member)))
  const structs = ends.filter(isStruct)
  return {
    steps,
    optional: AST.isOptional(endOf(steps)),
    nothing: [...ends.some(AST.isUndefined) ? [undefined] : [], ...ends.some(AST.isNull) ? [null] : []],
    structs,
    list: structs.length === 0 ? ends.find(isList) : undefined,
    leaves: present.filter((member) => !isStruct(endOf(member)) && !isList(endOf(member))),
    isUnion: structs.length > 0 && present.length > 1
  }
})

/** What a schema says about a value. Nothing when it can't be asked here: it needs a service, or a filter throws. */
export const answerOf = (ast: AST.AST, value: unknown): Result.Result<unknown, Schema.SchemaError> | undefined => {
  try {
    return Schema.decodeUnknownResult(Schema.make<Schema.Codec<unknown>>(ast))(value, { errors: "all" })
  } catch {
    return undefined
  }
}

/** Whether a field needs an answer: nothing isn't one, and neither is an empty text or list the schema refuses. */
export const isRequired = memoize((declared: AST.AST): boolean => {
  const { leaves: [leaf = []], list, nothing, optional } = kindOf(declared)
  if (optional || nothing.length > 0) return false
  if (list === undefined && !AST.isString(endOf(leaf))) return true
  const answer = answerOf(declared, list ? [] : "")
  return answer !== undefined && Result.isFailure(answer)
})

/** The values of a literal or an enum. */
export const valuesIn = (ast: AST.AST): ReadonlyArray<AST.LiteralValue> =>
  AST.isLiteral(ast) ? [ast.literal] : AST.isEnum(ast) ? ast.enums.map(([, value]) => value) : []

export const valuesOf = ({ leaves }: Kind): ReadonlyArray<AST.LiteralValue> =>
  leaves.flatMap((leaf) => valuesIn(endOf(leaf)))

/** What the schema writes about a value, from the outside in. What is on the key describes this field, so it wins. */
export const noteOf = (steps: ReadonlyArray<AST.AST>, name: "title" | "format"): string | undefined => {
  for (const { annotations, checks, context } of steps) {
    const found = context?.annotations?.[name] ?? checks?.at(-1)?.annotations?.[name] ?? annotations?.[name]
    if (Predicate.isString(found)) return found
  }
  return undefined
}

export const fieldsOf = memoize((struct: AST.Objects): ReadonlyMap<string, AST.AST> =>
  new Map(struct.propertySignatures.map(({ name, type }) => [String(name), type]))
)

export const tagsOf = (struct: AST.Objects): ReadonlyArray<AST.LiteralValue> => {
  const tag = fieldsOf(struct).get("_tag")
  return tag === undefined ? [] : valuesOf(kindOf(tag))
}

export const rowIn = ({ elements, rest }: AST.Arrays, index: number): AST.AST | undefined => elements[index] ?? rest[0]

/** Whether the first rows of a list differ from the others, as in a tuple with a rest. */
export const isMixed = ({ list }: Kind): boolean =>
  list !== undefined && list.elements.some((element) => element !== list.rest[0])

/** Whether it is this one of Effect's own classes. */
export const isOwn = (ast: AST.AST, name: "Date" | "Redacted"): ast is AST.Declaration =>
  AST.isDeclaration(ast) && get(ast.annotations, "representation.id") === `effect/schema/${name}`

/** The structs `value` may be: the one its `_tag` names, or all of them. */
export const structsFor = ({ structs }: Kind, value: unknown): ReadonlyArray<AST.Objects> => {
  const tag = get(value, "_tag")
  const named = tag === undefined ? [] : structs.filter((struct) => tagsOf(struct).some((known) => known === tag))
  return named.length > 0 ? named : structs
}

/** What the schema has at `path`: one place, or one for each branch that `draft` may be on. */
export const placesAt = (ast: AST.AST, path: string, draft: unknown): ReadonlyArray<AST.AST> => {
  let [places, value] = [[ast], draft]
  for (const key of segments(path)) {
    const held = value
    places = places.flatMap((place) => {
      const kind = kindOf(place)
      const inside = kind.list !== undefined
        ? isIndex(key) ? [rowIn(kind.list, Number(key))] : []
        : structsFor(kind, held).map((struct) => fieldsOf(struct).get(key))
      return inside.filter((found) => found !== undefined)
    })
    value = get(held, key)
  }
  return places
}

export const kindAt = (ast: AST.AST, path: string, draft: unknown): Kind | undefined => {
  const [place] = placesAt(ast, path, draft)
  return place && kindOf(place)
}
