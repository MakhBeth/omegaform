import { Match, Predicate, Redacted, Result, Schema, SchemaAST as AST, type SchemaIssue } from "effect"
import { candidate } from "./draft.ts"
import { describe, isDeclared, lookup, type Node, representation } from "./meta.ts"

type Params = Readonly<Record<string, unknown>>

/** Turns a message key and its parameters into text. `undefined` leaves the English default. */
export type Trans = (key: string, params?: Params) => string | undefined

/** A message about one path of the draft. The empty path is a general error, about no field in particular. */
export interface FieldError {
  readonly path: string
  readonly message: string
}

type Key =
  | "validation.empty"
  | "validation.not_a_valid"
  | "validation.number.expected"
  | "validation.integer.expected"
  | "validation.number.min"
  | "validation.number.max"
  | "validation.number.positive"
  | "validation.string.minLength"
  | "validation.string.maxLength"
  | "validation.email.invalid"

const english = {
  "validation.empty": () => "The field cannot be empty",
  "validation.not_a_valid": ({ type, message }) =>
    Predicate.isString(type)
      ? `The entered value is not a valid ${type}${Predicate.isString(message) ? `: ${message}` : ""}`
      : "The entered value is not valid",
  "validation.number.expected": ({ actualValue }) => `Expected a number, actual ${String(actualValue)}`,
  "validation.integer.expected": ({ actualValue }) => `Expected an integer, actual ${String(actualValue)}`,
  "validation.number.min": ({ minimum, isExclusive }) =>
    `The value should be ${isExclusive === true ? "larger than" : "at least"} ${String(minimum)}`,
  "validation.number.max": ({ maximum, isExclusive }) =>
    `The value should be ${isExclusive === true ? "smaller than" : "at most"} ${String(maximum)}`,
  "validation.number.positive": ({ isExclusive }) =>
    isExclusive === true ? "The value should be larger than 0" : "The value should be at least 0",
  "validation.string.minLength": ({ minLength }) => `The field requires at least ${String(minLength)} characters`,
  "validation.string.maxLength": ({ maxLength }) => `The field cannot have more than ${String(maxLength)} characters`,
  "validation.email.invalid": () => "The email address is not valid"
} satisfies { readonly [K in Key]: (params: Params) => string }

type Say = (key: Key, params?: Params) => string

interface Context {
  readonly say: Say
  readonly nodeAt: (path: string) => Node | undefined
  /** Inside a secret, whose value no message may show. */
  readonly secret: boolean
  /** The secret path that holds `path`, if one does. */
  readonly secretAround: (path: string) => string | undefined
}

const shown = (input: unknown, { secret }: Context): string => secret ? "<redacted>" : String(input)

const parseOptions: AST.ParseOptions = { errors: "all", reportInput: true }

const join = (path: ReadonlyArray<PropertyKey>): string => path.map(String).join(".")

const optionsOf = (ast: AST.AST | undefined): ReadonlyArray<AST.LiteralValue> | undefined =>
  ast !== undefined && AST.isUnion(ast) && ast.types.every(AST.isLiteral)
    ? ast.types.map((literal) => literal.literal)
    : undefined

/** A message the schema writes on the part that failed, the way Effect's own formatter finds it. */
const written = (issue: SchemaIssue.Issue): string | undefined => {
  const annotations: Readonly<Record<string, unknown>> | undefined = Match.value(issue).pipe(
    Match.tags({
      Pointer: () => undefined,
      Composite: () => undefined,
      Encoding: () => undefined,
      Filter: ({ filter }) => filter.annotations
    }),
    Match.orElse((other) => "annotations" in other ? other.annotations : other.ast.annotations)
  )
  const key = Match.value(issue).pipe(
    Match.tag("MissingKey", () => "messageMissingKey"),
    Match.tag("UnexpectedKey", () => "messageUnexpectedKey"),
    Match.orElse(() => "message")
  )
  const message = annotations?.[key]
  return Predicate.isString(message) ? message : undefined
}

const checkMessage = (issue: SchemaIssue.Filter, context: Context): string | undefined => {
  const { say } = context
  const known = representation(issue.filter)
  // SAFETY: a payload is JSON and `?? {}` takes away `null`: reading a key of it gives a value or `undefined`.
  const payload = (known?.payload ?? {}) as Params
  const input = issue.input
  const minLength = (minLength: unknown) =>
    minLength === 1 ? say("validation.empty") : say("validation.string.minLength", { minLength })
  const maxLength = (maxLength: unknown) => say("validation.string.maxLength", { maxLength })
  const min = (minimum: unknown, isExclusive: boolean) =>
    say(minimum === 0 ? "validation.number.positive" : "validation.number.min", { minimum, isExclusive })
  const max = (maximum: unknown, isExclusive: boolean) => say("validation.number.max", { maximum, isExclusive })
  switch (known?.id) {
    case "effect/schema/isMinLength":
      return minLength(payload["minLength"])
    case "effect/schema/isMaxLength":
      return maxLength(payload["maxLength"])
    case "effect/schema/isBetweenLength": {
      const length = Predicate.isString(input) || Array.isArray(input) ? input.length : 0
      return length < Number(payload["minimum"]) ? minLength(payload["minimum"]) : maxLength(payload["maximum"])
    }
    case "effect/schema/isInt":
      return say("validation.integer.expected", { actualValue: shown(input, context) })
    case "effect/schema/isGreaterThanOrEqualTo":
      return min(payload["minimum"], false)
    case "effect/schema/isGreaterThan":
      return min(payload["exclusiveMinimum"], true)
    case "effect/schema/isLessThanOrEqualTo":
      return max(payload["maximum"], false)
    case "effect/schema/isLessThan":
      return max(payload["exclusiveMaximum"], true)
    case "effect/schema/isBetween": {
      const below = payload["exclusiveMinimum"] === true
      const above = payload["exclusiveMaximum"] === true
      const minimum = Number(payload["minimum"])
      return Predicate.isNumber(input) && (below ? input <= minimum : input < minimum)
        ? min(payload["minimum"], below)
        : max(payload["maximum"], above)
    }
    default:
      // A check of its own: the text, if it has one, is on the issue inside.
      return undefined
  }
}

const leafMessage = (issue: SchemaIssue.Leaf, path: string, context: Context): string => {
  const { nodeAt, say } = context
  return Match.value(issue).pipe(
    Match.tags({
      MissingKey: () => say("validation.empty"),
      InvalidType: ({ ast, input }) => {
        if (input === undefined || AST.isString(ast)) return say("validation.empty")
        if (AST.isBoolean(ast)) return say("validation.not_a_valid", { type: "boolean" })
        if (AST.isNumber(ast)) return say("validation.number.expected", { actualValue: shown(input, context) })
        const options = AST.isArrays(ast) ? optionsOf(ast.rest[0]) : undefined
        return options === undefined
          ? say("validation.not_a_valid")
          : say("validation.not_a_valid", { type: "multiple", message: options.join(", ") })
      },
      InvalidValue: () => {
        const node = nodeAt(path)
        return node?.type === "string" && node.format === "email"
          ? say("validation.email.invalid")
          : say("validation.not_a_valid")
      }
    }),
    Match.orElse(() => say("validation.not_a_valid"))
  )
}

/**
 * Effect checks a `Schema.Redacted` without saying what failed inside it. Decoding the value it holds with
 * the schema inside tells.
 */
const insideSecret = ({ ast, input }: SchemaIssue.Composite): SchemaIssue.Issue | undefined => {
  if (!isDeclared(ast, "effect/schema/Redacted") || !Redacted.isRedacted(input)) return undefined
  const inside = Schema.make<Schema.Codec<unknown>>(ast.typeParameters[0]!)
  const result = Schema.decodeUnknownResult(inside)(Redacted.value(input), parseOptions)
  return Result.isFailure(result) ? result.failure.issue : undefined
}

const isSecret = (issue: SchemaIssue.Issue): boolean =>
  (Predicate.isTagged(issue, "Composite") || Predicate.isTagged(issue, "Encoding"))
  && isDeclared(issue.ast, "effect/schema/Redacted")

/** The paths where the issue names a secret. Other members of a union got the same value there. */
const secretPaths = (issue: SchemaIssue.Issue, path: ReadonlyArray<PropertyKey>, found: Set<string>): Set<string> => {
  if (isSecret(issue)) return found.add(join(path))
  const inside = (issues: ReadonlyArray<SchemaIssue.Issue>) => {
    for (const inner of issues) secretPaths(inner, path, found)
    return found
  }
  return Match.value(issue).pipe(
    Match.tags({
      Pointer: (pointer) => secretPaths(pointer.issue, [...path, ...pointer.path], found),
      Encoding: (encoding) => secretPaths(encoding.issue, path, found),
      Filter: (filter) => secretPaths(filter.issue, path, found),
      Composite: ({ issues }) => inside(issues),
      AnyOf: ({ issues }) => inside(issues)
    }),
    Match.orElse(() => found)
  )
}

const collect = (
  issue: SchemaIssue.Issue,
  path: ReadonlyArray<PropertyKey>,
  override: string | undefined,
  context: Context
): Array<FieldError> => {
  // A secret is one value: whatever fails inside it belongs to its own path, and no message shows it, also
  // when another member of a union got the same value.
  const around = context.secret ? undefined : context.secretAround(join(path))
  if (around !== undefined) {
    return collect(issue, path, override, { ...context, secret: true }).map((error) => ({ ...error, path: around }))
  }
  const message = override ?? written(issue)
  return Match.value(issue).pipe(
    Match.tags({
      Pointer: (pointer) => collect(pointer.issue, [...path, ...pointer.path], message, context),
      Encoding: (encoding) => collect(encoding.issue, path, message, context),
      Composite: (composite) => {
        const inside = insideSecret(composite)
        const issues = inside === undefined ? composite.issues : [inside]
        return issues.flatMap((inner) => collect(inner, path, message, context))
      },
      Filter: (filter) => collect(filter.issue, path, message ?? checkMessage(filter, context), context),
      AnyOf: (anyOf): Array<FieldError> => {
        if (message !== undefined) return [{ path: join(path), message }]
        const options = optionsOf(anyOf.ast)
        if (options !== undefined) {
          const select = { type: "select", message: options.join(", ") }
          return [{ path: join(path), message: context.say("validation.not_a_valid", select) }]
        }
        if (anyOf.issues.length > 0) return anyOf.issues.flatMap((inner) => collect(inner, path, undefined, context))
        return [{ path: join(path), message: context.say("validation.not_a_valid") }]
      }
    }),
    Match.orElse((leaf) => [{ path: join(path), message: message ?? leafMessage(leaf, join(path), context) }])
  )
}

/**
 * Decodes drafts of `schema`: the value on success, otherwise every error with its path and a message
 * from `trans`, or in English.
 */
export const makeValidator = <T, E>(
  schema: Schema.Codec<T, E>,
  trans?: Trans
): (draft: unknown) => Result.Result<T, ReadonlyArray<FieldError>> => {
  const root = describe(schema)
  const decode = Schema.decodeUnknownResult(schema)
  const say: Say = (key, params) => trans?.(key, params) ?? english[key](params ?? {})
  return (draft) => {
    const result = decode(candidate(root, draft), parseOptions)
    if (Result.isSuccess(result)) return Result.succeed(result.success)
    const issue = result.failure.issue
    const secrets = [...secretPaths(issue, [], new Set())]
    const context: Context = {
      say,
      nodeAt: (path) => lookup(root, path, draft),
      secret: false,
      secretAround: (path) => secrets.find((secret) => secret === "" || path === secret || path.startsWith(`${secret}.`))
    }
    return Result.fail(collect(issue, [], undefined, context))
  }
}
