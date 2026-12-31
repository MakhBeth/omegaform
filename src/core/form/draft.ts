/** The values of a form while people edit them. What isn't there yet comes from the schema. */
import { Effect, Equal, Exit, Option, Predicate, Result, Schema, SchemaAST as AST, type SchemaIssue } from "effect"
import { get, has, parentOf, remove, segments, set } from "../path.ts"
import { answerOf, endOf, fieldsOf, isOwn, type Kind, kindOf, placesAt, rowIn, tagsOf, valuesOf } from "./read.ts"

type Fields = Readonly<Record<string, unknown>>
type Building = ReadonlyArray<AST.Objects>

/** What a key gets that stays out of the draft. */
const absent: unique symbol = Symbol("absent")

const holderOf = (ast: AST.AST) => Schema.Struct({ value: Schema.make<Schema.Codec<unknown, unknown>>(ast) })

const valueIn = (exit: Exit.Exit<unknown, unknown>): Fields | undefined =>
  Exit.isSuccess(exit) && Predicate.isObject(exit.value) && "value" in exit.value ? exit.value : undefined

const decodedMissing = (ast: AST.AST) =>
  kindOf(ast).optional ? valueIn(Schema.decodeUnknownExit(holderOf(ast))({})) : undefined

/** The default the schema declares, on the side a form edits. One that needs a service counts as none. */
const declaredDefault = (ast: AST.AST): Fields | undefined => {
  const encoded = (value: unknown) => valueIn(Schema.encodeUnknownExit(holderOf(ast))(value))
  const constructed = ast.context?.constructorDefault
  const made = constructed && Effect.runSyncExit(constructed)
  const found = made !== undefined && Exit.isSuccess(made) ? encoded({ value: made.value }) : undefined
  if (found !== undefined) return found
  const decoded = decodedMissing(ast)
  if (decoded === undefined) return undefined
  // `encodingStrategy: "omit"` drops the key. The value itself will do, when it decodes to the same one.
  const isItself = kindOf(ast).structs.length === 1
    && Equal.equals(valueIn(Schema.decodeUnknownExit(holderOf(ast))(decoded)), decoded)
  return encoded(decoded) ?? (isItself ? decoded : undefined)
}

export const structOf = ({ isUnion, structs }: Kind, value: unknown): AST.Objects | undefined =>
  isUnion
    ? structs.find((struct) =>
        has(value, "_tag")
          ? tagsOf(struct).some((tag) => tag === get(value, "_tag"))
          : declaredDefault(fieldsOf(struct).get("_tag") ?? AST.never) !== undefined
      )
    : structs[0]

const emptyOf = ({ leaves: [leaf = []], list }: Kind): unknown => {
  if (list !== undefined) return list.elements.length === 0 ? [] : absent
  const end = endOf(leaf)
  if (AST.isBoolean(end)) return false
  return AST.isString(end) && !leaf.some(isDate) ? "" : absent
}

/** What a default around a union hides: its members stay on the decoded side. */
export const hiddenIn = (ast: AST.AST): ReadonlyArray<AST.AST> =>
  AST.isUnion(ast) && ast.encoding !== undefined
    ? ast.types.filter((type) => !AST.isNull(type) && !AST.isUndefined(type))
    : []

/** Also of a date that is written as text. */
export const isDate = (ast: AST.AST): boolean =>
  hiddenIn(ast).some(isDate) || [ast, ...(ast.encoding ?? []).map(({ to }) => to)].some((step) => isOwn(step, "Date"))

/** A date that is incomplete or doesn't exist, in the parts people type. The schema refuses it. */
export const HalfDate = Schema.TaggedStruct("PendingDate", {
  parts: Schema.Struct({ day: Schema.String, month: Schema.String, year: Schema.String })
})

/**
 * A text that starts with a day, as `Date` reads it the same everywhere: it takes `2024-1-5` for the local midnight.
 * A day that doesn't exist becomes half a date, which the schema refuses: `Date` turns 31 February into 2 March. Other
 * texts are the schema's.
 */
export const dayIn = (text: string): unknown => {
  const [, year, month = "", day = "", time] = /^(\d{4})-(\d\d?)-(\d\d?)(?!\d)(.*)/.exec(text) ?? []
  if (year === undefined) return text
  const whole = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  return new Date(whole).getUTCDate() === Number(day)
    ? `${whole}${time}`
    : HalfDate.make({ parts: { day: `${Number(day)}`, month: `${Number(month)}`, year } })
}

export const fresh = (ast: AST.AST, building: Building = []): unknown => {
  const declared = declaredDefault(ast)
  if (declared !== undefined) return fill(ast, declared["value"], building)
  const kind = kindOf(ast)
  if (kind.optional) return absent
  if (kind.nothing.length > 0) return kind.nothing[0]
  if (kind.structs.length === 0) return emptyOf(kind)
  const struct = structOf(kind, {})
  // Meeting a struct again means a recursive schema: the key stays out instead of growing forever.
  return struct === undefined ? {} : building.includes(struct) ? absent : fill(ast, {}, building)
}

/** `value` with everything it lacks, at any depth. The same one when it lacks nothing. */
export const fill = (ast: AST.AST, value: unknown, building: Building = []): unknown => {
  const kind = kindOf(ast)
  const { leaves, list } = kind
  // A day that doesn't exist is no value: the form asks for it, and never saves another day.
  if (Predicate.isString(value) && leaves.some((leaf) => leaf.some(isDate))) return dayIn(value)
  const struct = Predicate.isObject(value) ? structOf(kind, value) : undefined
  const parts: ReadonlyArray<readonly [name: string, type: AST.AST | undefined]> = struct !== undefined
    ? [...fieldsOf(struct)]
    : list !== undefined && Array.isArray(value) ? value.map((_, index) => [`${index}`, rowIn(list, index)]) : []
  const within = struct === undefined ? building : [...building, struct]
  return parts.reduce((made, [name, type]) => {
    if (type === undefined) return made
    const field = has(value, name) ? fill(type, get(value, name), within) : fresh(type, within)
    if (field === absent) return remove(made, name)
    return has(value, name) && Object.is(field, get(value, name)) ? made : set(made, name, field)
  }, value)
}

export const start = (ast: AST.AST, initial?: unknown): unknown => {
  const value = initial === undefined ? fresh(ast) : fill(ast, initial)
  return value === absent ? undefined : value
}

const put = (ast: AST.AST, draft: unknown, path: string, value: unknown): unknown => {
  if (has(draft, path) && Equal.equals(get(draft, path), value)) return draft
  const keys = segments(path)
  // A struct the write brought into being gets its other fields.
  return keys.reduce((made: unknown, _, depth) => {
    const at = keys.slice(0, depth).join(".")
    const [place] = Predicate.isObject(get(draft, at)) ? [] : placesAt(ast, at, made)
    return place === undefined ? made : set(made, at, fill(place, get(made, at)))
  }, set(draft, path, value))
}

// Without its key, a struct or a list with a decoding default would be saved as that default.
const comesBack = (ast: AST.AST): boolean => {
  const value = decodedMissing(ast)?.["value"]
  return value !== undefined && value !== null && !(Option.isOption(value) && Option.isNone(value))
}

const emptyValue = (ast: AST.AST): unknown => {
  const kind = kindOf(ast)
  const { list, nothing, optional, structs } = kind
  if (structs.length === 1 && nothing.length > 1 && comesBack(ast)) return null
  if (list !== undefined && list.rest.length > 0 && nothing[0] !== null && comesBack(ast)) return []
  if (nothing[0] === null) return null
  return optional ? absent : nothing.length > 0 ? undefined : emptyOf(kind)
}

/** How much a schema has against a value. What is about its kind, and not a check it fails, counts a bit more. */
const costOf = (issue: SchemaIssue.Issue): number => {
  if ("issue" in issue) return costOf(issue.issue)
  if (!("issues" in issue) || issue.issues.length === 0) return Predicate.isTagged(issue, "InvalidValue") ? 1 : 1.001
  const costs = issue.issues.map(costOf)
  return Predicate.isTagged(issue, "AnyOf") ? Math.min(...costs) : costs.reduce((sum, cost) => sum + cost)
}

const costIn = (ast: AST.AST, draft: unknown): number => {
  const answer = answerOf(ast, draft)
  return answer === undefined ? Number.NaN : Result.isFailure(answer) ? costOf(answer.failure.issue) : 0
}

const isNothing = (value: unknown) => value === "" || value === null || value === undefined

const emptied = (ast: AST.AST, draft: unknown, path: string, isChoice: boolean) => {
  const places = placesAt(ast, path, draft)
  const isText = (place: AST.AST) => isChoice && valuesOf(kindOf(place)).includes("")
  // Somebody chose the empty option, so that is what the schema hears first.
  return [...new Set([...places.some(isText) ? [""] : [], ...places.filter((place) => !isText(place)).map(emptyValue)])]
}

/** Empties a field the way the schema says it. Where branches of a union differ, the first way the schema accepts. */
const empty = (ast: AST.AST, draft: unknown, path: string, isChoice: boolean): unknown => {
  const values = emptied(ast, draft, path, isChoice)
  const drafts = (values.length === 0 ? [absent] : values).map((value) => {
    if (value !== absent) return put(ast, draft, path, value)
    // A row keeps its place so the following rows don't move.
    return Array.isArray(get(draft, parentOf(path))) ? put(ast, draft, path, undefined) : remove(draft, path)
  })
  if (drafts.length === 1) return drafts[0]
  const costs = drafts.map((one) => costIn(ast, one))
  return drafts[costs.indexOf(Math.min(...costs))] ?? drafts[0]
}

/** Writes a value at `path`. `""`, `null` and `undefined` empty the field. */
export const write = (ast: AST.AST, draft: unknown, path: string, value: unknown): unknown => {
  if (isNothing(value)) return empty(ast, draft, path, value === "")
  const [place] = placesAt(ast, path, draft)
  return put(ast, draft, path, place === undefined ? value : fill(place, value))
}

/** Which of `paths` are empty in a way that only the rest of the draft can tell. */
export const unclearIn = (ast: AST.AST, draft: unknown, paths: ReadonlyArray<string>): ReadonlyArray<string> =>
  paths.filter((path) => isNothing(get(draft, path)) && emptied(ast, draft, path, get(draft, path) === "").length > 1)

/** Says again that the fields at `paths` are empty: an edit elsewhere may have put a union on another branch. */
export const emptyAgain = (ast: AST.AST, draft: unknown, paths: ReadonlyArray<string>): unknown =>
  paths.reduce((made, path) => empty(ast, made, path, get(made, path) === ""), draft)
