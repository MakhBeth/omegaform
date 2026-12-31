/** Secrets. People edit the text, the schema makes a `Redacted` of it, and nothing says what is in there. */
import { Predicate, Redacted, Result, Schema, SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import { get, segments, set } from "../path.ts"
import type { Check, Found } from "./check.ts"
import { fieldsOf, isOwn, kindOf, placesAt } from "./read.ts"

type Any = Schema.Codec<unknown, unknown>

export const labelOf = (ast: AST.AST): string | undefined => {
  const label = get(ast.annotations, "representation.payload.label")
  return Predicate.isString(label) ? label : undefined
}

/** `Schema.Redacted` takes a value that is wrapped already. This one wraps it, as `Schema.RedactedFromValue` does. */
const wrapping = (ast: AST.Declaration, inside: AST.AST): AST.AST => {
  const { annotations = {}, checks, context } = ast
  const from = Schema.RedactedFromValue(Schema.make<Any>(opened(inside)), { label: labelOf(ast) })
  const checked = Schema.make<typeof from>((checks === undefined ? from : from.check(...checks)).ast)
  // SAFETY: what the key says was said about this value.
  const named = checked.annotate({ ...annotations }).annotateKey({ ...context?.annotations } as {})
  const made = context?.constructorDefault
  // SAFETY: the default was made for this schema, whose type stays the same.
  const whole = made === undefined ? named : named.pipe(Schema.withConstructorDefault(made as never))
  return AST.isOptional(ast) ? Schema.optionalKey(whole).ast : whole.ast
}

/** The schema whose encoded side has the values of its secrets, as people edit them. */
export const opened: (ast: AST.AST) => AST.AST = memoize((ast) => {
  const links = ast.encoding ?? []
  const last = links.at(-1)
  if (last !== undefined) {
    const to = opened(last.to)
    if (to === last.to) return ast
    return links.reduce(
      // SAFETY: the links of this schema, put back as they were.
      (made, link) => AST.decodeTo(link === last ? to : link.to, made, link.transformation as never),
      AST.toType(ast)
    )
  }
  const [inside] = isOwn(ast, "Redacted") ? ast.typeParameters : []
  if (isOwn(ast, "Redacted") && inside !== undefined) return wrapping(ast, inside)
  return within(ast)
})

/** The same schema when it has no secret, so what is remembered about it stays. */
const within = (ast: AST.AST): AST.AST => {
  const { annotations, checks, context } = ast
  const rest = [annotations, checks, undefined, context] as const
  if (AST.isSuspend(ast)) return new AST.Suspend(() => opened(ast.thunk()), ...rest)
  if (AST.isUnion(ast)) {
    const types = ast.types.map(opened)
    return types.every((type, index) => type === ast.types[index]) ? ast : new AST.Union(types, ast.options, ...rest)
  }
  if (AST.isArrays(ast)) {
    const [elements, more] = [ast.elements.map(opened), ast.rest.map(opened)]
    const isSame = [...elements, ...more].every((type, index) => type === [...ast.elements, ...ast.rest][index])
    return isSame ? ast : new AST.Arrays(ast.isMutable, elements, more, ...rest)
  }
  if (!AST.isObjects(ast)) return ast
  const fields = ast.propertySignatures.map(({ name, type }) => new AST.PropertySignature(name, opened(type)))
  const isSame = fields.every(({ type }, index) => type === ast.propertySignatures[index]?.type)
  return isSame ? ast : new AST.Objects(fields, ast.indexSignatures, ...rest)
}

/** `value` with the text of each secret in place of its `Redacted`. */
export const unwrapped = (value: unknown): unknown => {
  if (Redacted.isRedacted(value)) return unwrapped(Redacted.value(value))
  const isPlain = Array.isArray(value)
    || (Predicate.isObject(value) && Object.getPrototypeOf(value) === Object.prototype)
  if (!isPlain) return value
  return Object.entries(value).reduce((made: unknown, [name, field]) => {
    const inside = unwrapped(field)
    return inside === field ? made : set(made, name, inside)
  }, value)
}

/** Whether a value, once decoded, is a secret. */
export const hides = memoize((ast: AST.AST): boolean =>
  isOwn(ast, "Redacted")
  || (ast.encoding ?? []).some(({ to }) => hides(to))
  || (AST.isUnion(ast) && ast.types.some(hides)))

/** Whether a secret is anywhere in a value, also where a form has no name for it, such as in a record. */
export const hidesAny = memoize((ast: AST.AST): boolean => {
  const seen = new Set<AST.AST>()
  const visit = (ast: AST.AST): boolean => {
    if (seen.has(ast)) return false
    seen.add(ast)
    const isSecret: boolean = isOwn(ast, "Redacted")
    if (isSecret || (ast.encoding ?? []).some(({ to }) => visit(to))) return true
    if (AST.isSuspend(ast)) return visit(ast.thunk())
    if (AST.isUnion(ast)) return ast.types.some(visit)
    if (AST.isArrays(ast)) return [...ast.elements, ...ast.rest].some(visit)
    if (AST.isDeclaration(ast)) return ast.typeParameters.some(visit)
    return AST.isObjects(ast) && [...ast.propertySignatures, ...ast.indexSignatures].some(({ type }) => visit(type))
  }
  return visit(ast)
})

/** A form has no rows where the value may be a struct as well, so secrets in such a list have no path of their own. */
const hidesRows = (ast: AST.AST): boolean =>
  AST.isUnion(ast) && kindOf(ast).list === undefined
  && ast.types.some((type) => AST.isArrays(type) && [...type.elements, ...type.rest].some(hides))

/** A secret is one value: what is wrong inside it is wrong with all of it. */
const secretAround = (ast: AST.AST, draft: unknown, path: string): string | undefined => {
  const keys = segments(path)
  return [...keys, ""].map((_, depth) => keys.slice(0, depth).join(".")).find((at, depth) => {
    const places = placesAt(ast, at, draft)
    const isInOpen = places.some((place) =>
      AST.isUnion(place)
      && place.types.some((type) =>
        !hides(type) && kindOf(type).structs.some((struct) => fieldsOf(struct).has(keys[depth] ?? ""))))
    return !isInOpen && places.some((place) => hides(place) || hidesRows(place))
  })
}

/** The check of a form with secrets. It says where a secret is wrong, and never what is in it. */
export const hiding = <T>(ast: AST.AST, check: Check<T>): Check<T> => (draft, isTaken) =>
  Result.mapError(check(draft, isTaken), (all) =>
    all.map((found): Found => {
      const path = secretAround(ast, draft, found.path)
      return path === undefined ? found : { ...found, path, isSecret: true }
    }))
