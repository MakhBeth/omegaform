import { Match, Predicate, Redacted, Result, Schema, SchemaAST as AST, type SchemaIssue } from "effect"
import { dateProblem, isPendingDate, isPendingTime } from "./date.ts"
import { candidate } from "./draft.ts"
import { type ArrayNode, describe, filterMeta, holdsSecret, isDeclared, lookup, type Node } from "./meta.ts"
import { around, child, get } from "./path.ts"
import { type ErrorKey, isErrorKey, type Params, resolveTrans, type Trans, type TransInput, type ValidationKey } from "./trans.ts"

export type { Trans } from "./trans.ts"

/** A message about one path of the draft. The empty path is a general error, about no field in particular. */
export interface FieldError {
  readonly path: string
  readonly message: string
}

/** An error of the server. With a `key`, `trans` can translate its message: `.errors.` keeps it apart from our own. */
export interface ServerError extends FieldError {
  readonly key?: ErrorKey
  readonly params?: Readonly<Record<string, string | number>>
}

/** A language-independent validation issue, formatted on read so locale changes never stale errors or caches. */
export type ValidationIssue =
  | {
    readonly path: string
    readonly key: ValidationKey
    readonly params?: Params
    /** What to say instead when the list is drawn as rows: the schema can't tell rows from checkboxes. */
    readonly rows?: RowsText
  }
  | ({ readonly path: string } & WrittenText)

/** A message the schema writes itself. With a `key`, a translation takes its place. */
interface WrittenText {
  readonly message: string
  readonly key?: ErrorKey
  readonly params?: Params
}

interface RowsText {
  readonly key: "validation.rows.minLength" | "validation.rows.maxLength"
  readonly params: Params
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

const spoken = (day: unknown) => longDate.format(new Date(String(day)))

const listed = (names: ReadonlyArray<string>) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

const english = {
  "validation.empty": () => "Enter a value",
  "validation.again": () => "Enter it again",
  "validation.not_a_valid": ({ type, message }) => {
    if ((type === "select" || type === "multiple") && Predicate.isString(message)) return `Choose from ${message}`
    if (type === "boolean") return "Choose yes or no"
    return Predicate.isString(type)
      ? `Enter a valid ${type}${Predicate.isString(message) ? `: ${message}` : ""}`
      : "Enter a valid value"
  },
  "validation.number.expected": () => "Enter a number",
  "validation.integer.expected": () => "Enter a whole number",
  "validation.number.min": ({ minimum, isExclusive }) =>
    isExclusive === true ? `Enter a number greater than ${String(minimum)}` : `Enter ${String(minimum)} or more`,
  "validation.number.max": ({ maximum, isExclusive }) =>
    isExclusive === true ? `Enter a number less than ${String(maximum)}` : `Enter ${String(maximum)} or less`,
  "validation.number.positive": ({ isExclusive }) =>
    isExclusive === true ? "Enter a number greater than 0" : "Enter 0 or more",
  "validation.string.minLength": ({ minLength }) => `Enter at least ${String(minLength)} characters`,
  "validation.string.maxLength": ({ maxLength }) => `Enter ${String(maxLength)} characters or fewer`,
  "validation.array.minLength": ({ minLength }) => `Choose at least ${String(minLength)}`,
  "validation.array.maxLength": ({ maxLength }) => `Choose ${String(maxLength)} or fewer`,
  "validation.rows.minLength": ({ minLength, missing }) =>
    minLength === missing
      ? `Add at least ${String(minLength)}`
      : `Add ${String(missing)} more. You need at least ${String(minLength)}`,
  "validation.rows.maxLength": ({ extra, maxLength }) =>
    `Remove ${String(extra)}. You can have up to ${String(maxLength)}`,
  "validation.date.missing": (missing) =>
    `Enter ${listed(["day", "month", "year"].flatMap((part) => missing[part] === true ? [`the ${part}`] : []))}`,
  "validation.date.day": ({ last }) => `Enter a day from 1 to ${String(last)}`,
  "validation.date.month": () => "Enter the month as a number from 1 to 12",
  "validation.date.year": () => "Enter the year with 4 digits",
  "validation.date.min": ({ minimum, isExclusive }) =>
    isExclusive === true ? `Enter a date after ${spoken(minimum)}` : `Enter ${spoken(minimum)} or later`,
  "validation.date.max": ({ maximum, isExclusive }) =>
    isExclusive === true ? `Enter a date before ${spoken(maximum)}` : `Enter ${spoken(maximum)} or earlier`,
  "validation.time.expected": () => "Enter a time like 14:30",
  "validation.email.invalid": () => "Enter an email address like name@example.com"
} satisfies { readonly [K in ValidationKey]: (params: Params) => string }

interface KeyedText {
  readonly key: ValidationKey
  readonly params?: Params
  readonly rows?: RowsText
}

type IssueText = KeyedText | WrittenText

const say = (key: ValidationKey, params?: Params): KeyedText => params === undefined ? { key } : { key, params }

const tooFewRows = (minLength: number, length: number): RowsText => ({
  key: "validation.rows.minLength",
  params: { minLength, missing: minLength - length }
})

export const formatIssue = (issue: ValidationIssue, trans?: Trans, asRows = false): FieldError => {
  if ("message" in issue) {
    const { key, message, params, path } = issue
    return { path, message: (key === undefined ? undefined : trans?.(key, params)) ?? message }
  }
  const { key, params } = asRows && issue.rows !== undefined ? issue.rows : issue
  return { path: issue.path, message: trans?.(key, params) ?? english[key](params ?? {}) }
}

interface OpenTag {
  readonly path: string
  readonly value: unknown
  readonly options: ReadonlyArray<AST.LiteralValue>
}

interface Context {
  readonly nodeAt: (path: string) => Node | undefined
  readonly openTagAt: (path: string) => OpenTag | undefined
  /** How many rows the list at `path` has. */
  readonly rowsAt: (path: string) => number
  /** Inside a secret, whose value no message may show. */
  readonly secret: boolean
  /** The secret path that holds `path`, if one does. */
  readonly secretAround: (path: string) => string | undefined
  /** The `key` of the filter around, for the text it returns. */
  readonly translation: Translation
}

const shown = (input: unknown, { secret }: Context): string => secret ? "<redacted>" : String(input)

const parseOptions: AST.ParseOptions = { errors: "all", reportInput: true }

const join = (path: ReadonlyArray<PropertyKey>): string => path.map(String).join(".")

const optionsOf = (ast: AST.AST | undefined): ReadonlyArray<AST.LiteralValue> | undefined =>
  ast !== undefined && AST.isUnion(ast) && ast.types.every(AST.isLiteral)
    ? ast.types.map((literal) => literal.literal)
    : undefined

type Translation = Omit<WrittenText, "message">

/** The `key` and `params` a schema annotates a message with. */
const translationIn = ({ key, params }: Readonly<Record<string, unknown>> = {}): Translation => {
  if (!Predicate.isString(key) || !isErrorKey(key)) return {}
  return Predicate.isReadonlyObject(params) ? { key, params } : { key }
}

/** A message the schema writes on the part that failed, the way Effect's own formatter finds it. */
const written = (issue: SchemaIssue.Issue, { translation }: Context): WrittenText | undefined => {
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
  if (!Predicate.isString(message)) return undefined
  const own = translationIn(annotations)
  // The text a filter returns is on the issue inside, and its `key` on the filter.
  return { message, ...(Predicate.isTagged(issue, "InvalidValue") && own.key === undefined ? translation : own) }
}

// People type a day, which is its midnight in UTC: with a limit at noon, that day is too early for a minimum and
// early enough for a maximum.
const dateMin = (bound: unknown, isExclusive: boolean): IssueText => {
  const [day, time] = String(bound).split("T")
  return say("validation.date.min", { minimum: day, isExclusive: isExclusive || time !== "00:00:00.000Z" })
}

const dateMax = (bound: unknown, isExclusive: boolean): IssueText => {
  const [day, time] = String(bound).split("T")
  return say("validation.date.max", { maximum: day, isExclusive: isExclusive && time === "00:00:00.000Z" })
}

const pendingMessage = (input: unknown): IssueText | undefined => {
  if (isPendingTime(input)) return say("validation.time.expected")
  const problem = isPendingDate(input) ? dateProblem(input.parts) : undefined
  return problem && say(problem.key, problem.params)
}

const checkMessage = (issue: SchemaIssue.Filter, context: Context): IssueText | undefined => {
  const { id, payload } = filterMeta(issue.filter)
  const input = issue.input
  const minLength = (minLength: unknown): IssueText => {
    const list = Array.isArray(input)
    const text = minLength === 1
      ? say("validation.empty")
      : say(list ? "validation.array.minLength" : "validation.string.minLength", { minLength })
    return list ? { ...text, rows: tooFewRows(Number(minLength), input.length) } : text
  }
  const maxLength = (maxLength: unknown): KeyedText => {
    if (!Array.isArray(input)) return say("validation.string.maxLength", { maxLength })
    const extra = input.length - Number(maxLength)
    return {
      ...say("validation.array.maxLength", { maxLength }),
      rows: { key: "validation.rows.maxLength", params: { maxLength, extra } }
    }
  }
  const min = (minimum: unknown, isExclusive: boolean) =>
    say(minimum === 0 ? "validation.number.positive" : "validation.number.min", { minimum, isExclusive })
  const max = (maximum: unknown, isExclusive: boolean) => say("validation.number.max", { maximum, isExclusive })
  return Match.value(id).pipe(
    Match.when("effect/schema/isMinLength", () => minLength(payload["minLength"])),
    Match.when("effect/schema/isMaxLength", () => maxLength(payload["maxLength"])),
    Match.when("effect/schema/isBetweenLength", () => {
      const length = Predicate.isString(input) || Array.isArray(input) ? input.length : 0
      return length < Number(payload["minimum"]) ? minLength(payload["minimum"]) : maxLength(payload["maximum"])
    }),
    Match.when("effect/schema/isInt", () => say("validation.integer.expected", { actualValue: shown(input, context) })),
    Match.when("effect/schema/isGreaterThanOrEqualTo", () => min(payload["minimum"], false)),
    Match.when("effect/schema/isGreaterThan", () => min(payload["exclusiveMinimum"], true)),
    Match.when("effect/schema/isLessThanOrEqualTo", () => max(payload["maximum"], false)),
    Match.when("effect/schema/isLessThan", () => max(payload["exclusiveMaximum"], true)),
    Match.when("effect/schema/isBetween", () => {
      const below = payload["exclusiveMinimum"] === true
      const above = payload["exclusiveMaximum"] === true
      const minimum = Number(payload["minimum"])
      return Predicate.isNumber(input) && (below ? input <= minimum : input < minimum)
        ? min(payload["minimum"], below)
        : max(payload["maximum"], above)
    }),
    Match.when("effect/schema/isGreaterThanOrEqualToDate", () => dateMin(payload["minimum"], false)),
    Match.when("effect/schema/isGreaterThanDate", () => dateMin(payload["exclusiveMinimum"], true)),
    Match.when("effect/schema/isLessThanOrEqualToDate", () => dateMax(payload["maximum"], false)),
    Match.when("effect/schema/isLessThanDate", () => dateMax(payload["exclusiveMaximum"], true)),
    Match.when("effect/schema/isBetweenDate", () => {
      const below = payload["exclusiveMinimum"] === true
      const above = payload["exclusiveMaximum"] === true
      const minimum = new Date(String(payload["minimum"]))
      return Predicate.isDate(input) && (below ? input <= minimum : input < minimum)
        ? dateMin(payload["minimum"], below)
        : dateMax(payload["maximum"], above)
    }),
    // Custom checks can supply a message on the inner issue.
    Match.orElse(() => undefined)
  )
}

const leafMessage = (issue: SchemaIssue.Leaf, path: string, context: Context): IssueText => {
  const { nodeAt } = context
  return Match.value(issue).pipe(
    Match.tags({
      MissingKey: () => say("validation.empty"),
      InvalidType: ({ ast, input }) => {
        const pending = pendingMessage(input)
        if (pending !== undefined) return pending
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
const secretPaths = (issue: SchemaIssue.Issue, path: ReadonlyArray<PropertyKey>): ReadonlyArray<string> => {
  if (isSecret(issue)) return [join(path)]
  const inside = ({ issues }: { readonly issues: ReadonlyArray<SchemaIssue.Issue> }) =>
    issues.flatMap((inner) => secretPaths(inner, path))
  return Match.value(issue).pipe(
    Match.tags({
      Pointer: (pointer) => secretPaths(pointer.issue, [...path, ...pointer.path]),
      Encoding: (encoding) => secretPaths(encoding.issue, path),
      Filter: (filter) => secretPaths(filter.issue, path),
      Composite: inside,
      AnyOf: inside
    }),
    Match.orElse(() => [])
  )
}

const openTag = (root: Node, draft: unknown, path: string): OpenTag | undefined => {
  const node = lookup(root, path, draft)
  if (node?.type !== "union" || node.leaf !== undefined || node.tag === undefined) return undefined
  const tagPath = child(path, "_tag")
  const value = get(draft, tagPath)
  const { options } = node.tag
  return options.some((option) => option === value) ? undefined : { path: tagPath, value, options }
}

const tagMessage = ({ options, value }: OpenTag): IssueText =>
  value === undefined
    ? say("validation.empty")
    : say("validation.not_a_valid", { type: "select", message: options.join(", ") })

const listAt = (context: Context, path: ReadonlyArray<PropertyKey>): ArrayNode | undefined => {
  const node = context.nodeAt(join(path))
  return node?.type === "array" ? node : undefined
}

/** A list that can grow and lacks some rows. Effect reports each of them on the path it would have. */
const missingRows = (
  path: ReadonlyArray<PropertyKey>,
  context: Context
): { readonly list: ReadonlyArray<PropertyKey>; readonly length: number; readonly rows: RowsText } | undefined => {
  const around = path.slice(0, -1)
  const inList = listAt(context, around)?.rest !== undefined
  const [list, length] = inList ? [around, context.rowsAt(join(around))] : [path, 0]
  const node = listAt(context, list)
  if (node?.rest === undefined) return undefined
  const required = node.elements.filter(({ optionalKey }) => !optionalKey).length
  return { list, length, rows: tooFewRows(Math.max(1, required), length) }
}

const collect = (
  issue: SchemaIssue.Issue,
  path: ReadonlyArray<PropertyKey>,
  override: IssueText | undefined,
  context: Context
): Array<ValidationIssue> => {
  // A secret is one value: whatever fails inside it belongs to its own path, and no message shows it, also
  // when another member of a union got the same value.
  const around = context.secret ? undefined : context.secretAround(join(path))
  if (around !== undefined) {
    return collect(issue, path, override, { ...context, secret: true }).map((error) => ({ ...error, path: around }))
  }
  const text: IssueText | undefined = override ?? written(issue, context)
  return Match.value(issue).pipe(
    Match.tags({
      Pointer: (pointer) => collect(pointer.issue, [...path, ...pointer.path], text, context),
      Encoding: (encoding) => collect(encoding.issue, path, text, { ...context, translation: {} }),
      Composite: (composite) => {
        const inside = insideSecret(composite)
        const issues = inside === undefined ? composite.issues : [inside]
        return issues.flatMap((inner) => collect(inner, path, text, context))
      },
      Filter: (filter) =>
        collect(filter.issue, path, text ?? checkMessage(filter, context), {
          ...context,
          translation: translationIn(filter.filter.annotations)
        }),
      AnyOf: (anyOf): Array<ValidationIssue> => {
        // No errors inside: no branch applied, so what is wrong is the tag.
        const tag = anyOf.issues.length === 0 ? context.openTagAt(join(path)) : undefined
        if (tag !== undefined) return [{ path: tag.path, ...(text ?? tagMessage(tag)) }]
        if (text !== undefined) return [{ path: join(path), ...text }]
        const pending = pendingMessage(anyOf.input)
        if (pending !== undefined) return [{ path: join(path), ...pending }]
        const options = optionsOf(anyOf.ast)
        if (options !== undefined) {
          return [{ path: join(path), ...say("validation.not_a_valid", { type: "select", message: options.join(", ") }) }]
        }
        if (anyOf.issues.length > 0) return anyOf.issues.flatMap((inner) => collect(inner, path, undefined, context))
        const node = context.nodeAt(join(path))
        if (node?.type !== "number") return [{ path: join(path), ...say("validation.not_a_valid") }]
        // A union with a `RedactedFromValue` fails here with no issue inside, so only its schema says it is secret.
        const secret = context.secret || holdsSecret(node.ast)
        const actualValue = shown(anyOf.input, { ...context, secret })
        return [{ path: join(path), ...say("validation.number.expected", { actualValue }) }]
      }
    }),
    Match.tag("MissingKey", (leaf) => {
      const missing = missingRows(path, context)
      if (missing === undefined) return [{ path: join(path), ...(text ?? leafMessage(leaf, join(path), context)) }]
      // One message for the list, however many rows it lacks.
      if (missing.list !== path && path.at(-1) !== missing.length) return []
      return [{ path: join(missing.list), ...(text ?? { ...say("validation.empty"), rows: missing.rows }) }]
    }),
    Match.orElse((leaf) => [{ path: join(path), ...(text ?? leafMessage(leaf, join(path), context)) }])
  )
}

/**
 * Decodes drafts of `schema`: the value on success, otherwise language-independent issues formatted on read.
 */
export const issuesFor = <T, E>(
  schema: Schema.Codec<T, E>
): (draft: unknown) => Result.Result<T, ReadonlyArray<ValidationIssue>> => {
  const root = describe(schema)
  const decode = Schema.decodeUnknownResult(schema)
  return (draft) => {
    const result = decode(candidate(root, draft), parseOptions)
    if (Result.isSuccess(result)) return Result.succeed(result.success)
    const issue = result.failure.issue
    const secrets = new Set(secretPaths(issue, []))
    const context: Context = {
      nodeAt: (path) => lookup(root, path, draft),
      openTagAt: (path) => openTag(root, draft, path),
      rowsAt: (path) => {
        const held = get(draft, path)
        return Array.isArray(held) ? held.length : 0
      },
      secret: false,
      secretAround: (path) => around(path).find((outer) => secrets.has(outer)),
      translation: {}
    }
    return Result.fail(collect(issue, [], undefined, context))
  }
}

/**
 * Decodes drafts of `schema`: the value on success, otherwise every error with its path and a message
 * from `trans`, or in English.
 */
export const validatorFor = <T, E>(
  schema: Schema.Codec<T, E>,
  trans?: TransInput
): (draft: unknown) => Result.Result<T, ReadonlyArray<FieldError>> => {
  const validate = issuesFor(schema)
  const format = resolveTrans(trans)
  return (draft) => Result.mapError(validate(draft), (issues) => issues.map((issue) => formatIssue(issue, format)))
}
