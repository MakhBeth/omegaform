import { Predicate, Redacted, Result, Schema, SchemaAST as AST, type SchemaIssue } from "effect"
import { dateProblem, isPendingDate, isPendingTime } from "./date.ts"
import { candidate } from "./draft.ts"
import { around, child, get, parentOf } from "./path.ts"
import {
  annotated,
  filterMeta,
  isDeclared,
  isSecret,
  type Kind,
  kindAt,
  kindOf,
  membersOf,
  tagsOf,
  typeOf
} from "./steps.ts"
import { type ErrorKey, isErrorKey, type Params, type ValidationKey } from "./trans.ts"

/** A message about one path of the draft. The empty path is a general error, about no field in particular. */
export interface FieldError {
  readonly path: string
  readonly message: string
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

interface KeyedText {
  readonly key: ValidationKey
  readonly params?: Params
  readonly rows?: RowsText
}

type IssueText = KeyedText | WrittenText

const say = (key: ValidationKey, params?: Params): KeyedText => params === undefined ? { key } : { key, params }

type Translation = Omit<WrittenText, "message">

interface Context {
  readonly ast: AST.AST
  readonly draft: unknown
  /** Inside a secret, whose value no message may show. */
  readonly secret: boolean
  /** The paths of the secrets the issue names. */
  readonly secrets: ReadonlySet<string>
  /** The `key` of the filter around, for the text it returns. */
  readonly translation: Translation
}

const kindIn = ({ ast, draft }: Context, path: string): Kind | undefined => kindAt(ast, path, draft)

const shown = (input: unknown, secret: boolean): string => secret ? "<redacted>" : String(input)

const parseOptions: AST.ParseOptions = { errors: "all", reportInput: true }

const optionsOf = (ast: AST.AST | undefined): string | undefined =>
  ast !== undefined && AST.isUnion(ast) && ast.types.every(AST.isLiteral)
    ? ast.types.map(({ literal }) => literal).join(", ")
    : undefined

/** The `key` and `params` a schema annotates a message with. */
const translationIn = ({ key, params }: Readonly<Record<string, unknown>> = {}): Translation => {
  if (!Predicate.isString(key) || !isErrorKey(key)) return {}
  return Predicate.isReadonlyObject(params) ? { key, params } : { key }
}

const annotationsOf = (issue: SchemaIssue.Issue): Readonly<Record<string, unknown>> | undefined => {
  if (Predicate.isTagged(issue, "Filter")) return issue.filter.annotations
  // These only lead to the issue inside.
  if (["Pointer", "Composite", "Encoding"].some((tag) => Predicate.isTagged(issue, tag))) return undefined
  return "annotations" in issue ? issue.annotations : "ast" in issue ? issue.ast.annotations : undefined
}

/** A message the schema writes on the part that failed, the way Effect's own formatter finds it. */
const written = (issue: SchemaIssue.Issue, translation: Translation): WrittenText | undefined => {
  const annotations = annotationsOf(issue)
  const isAboutKey = Predicate.isTagged(issue, "MissingKey") || Predicate.isTagged(issue, "UnexpectedKey")
  const message = annotations?.[isAboutKey ? `message${issue._tag}` : "message"]
  if (!Predicate.isString(message)) return undefined
  const own = translationIn(annotations)
  // The text a filter returns is on the issue inside, and its `key` on the filter.
  return { message, ...(Predicate.isTagged(issue, "InvalidValue") && own.key === undefined ? translation : own) }
}

const tooFewRows = (minLength: number, length: number): RowsText => ({
  key: "validation.rows.minLength",
  params: { minLength, missing: minLength - length }
})

const tooShort = (minLength: unknown, input: unknown): IssueText => {
  const list = Array.isArray(input)
  const text = minLength === 1
    ? say("validation.empty")
    : say(list ? "validation.array.minLength" : "validation.string.minLength", { minLength })
  return list ? { ...text, rows: tooFewRows(Number(minLength), input.length) } : text
}

const tooLong = (maxLength: unknown, input: unknown): KeyedText => {
  if (!Array.isArray(input)) return say("validation.string.maxLength", { maxLength })
  const extra = input.length - Number(maxLength)
  return {
    ...say("validation.array.maxLength", { maxLength }),
    rows: { key: "validation.rows.maxLength", params: { maxLength, extra } }
  }
}

type Limit = (bound: unknown, isExclusive: boolean) => IssueText

interface Limits {
  readonly min: Limit
  readonly max: Limit
  readonly read: (bound: unknown) => number
}

const numbers: Limits = {
  min: (minimum, isExclusive) =>
    say(minimum === 0 ? "validation.number.positive" : "validation.number.min", { minimum, isExclusive }),
  max: (maximum, isExclusive) => say("validation.number.max", { maximum, isExclusive }),
  read: Number
}

// People type a day, which is its midnight in UTC: with a limit at noon, that day is too early for a minimum and
// early enough for a maximum.
const isMidnight = (time: string | undefined) => time === "00:00:00.000Z"

const dates: Limits = {
  min: (bound, isExclusive) => {
    const [minimum, time] = String(bound).split("T")
    return say("validation.date.min", { minimum, isExclusive: isExclusive || !isMidnight(time) })
  },
  max: (bound, isExclusive) => {
    const [maximum, time] = String(bound).split("T")
    return say("validation.date.max", { maximum, isExclusive: isExclusive && isMidnight(time) })
  },
  read: (bound) => Date.parse(String(bound))
}

/** What a failed check of Effect's says. Custom checks can supply a message on the inner issue. */
const checkText = ({ filter, input }: SchemaIssue.Filter, secret: boolean): IssueText | undefined => {
  const { id, payload } = filterMeta(filter)
  const { exclusiveMaximum, exclusiveMinimum, maximum, minimum } = payload
  const { max, min, read } = id?.endsWith("Date") === true ? dates : numbers
  switch (id?.replace("effect/schema/is", "").replace("Date", "")) {
    case "MinLength":
      return tooShort(payload["minLength"], input)
    case "MaxLength":
      return tooLong(payload["maxLength"], input)
    case "BetweenLength": {
      const length = Predicate.isString(input) || Array.isArray(input) ? input.length : 0
      return length < Number(minimum) ? tooShort(minimum, input) : tooLong(maximum, input)
    }
    case "Int":
      return say("validation.integer.expected", { actualValue: shown(input, secret) })
    case "GreaterThanOrEqualTo":
      return min(minimum, false)
    case "GreaterThan":
      return min(exclusiveMinimum, true)
    case "LessThanOrEqualTo":
      return max(maximum, false)
    case "LessThan":
      return max(exclusiveMaximum, true)
    case "Between": {
      const [least, isAbove] = [read(minimum), exclusiveMinimum === true]
      const isBelow = isAbove ? Number(input) <= least : Number(input) < least
      return isBelow ? min(minimum, isAbove) : max(maximum, exclusiveMaximum === true)
    }
    default:
      return undefined
  }
}

const pendingText = (input: unknown): IssueText | undefined => {
  if (isPendingTime(input)) return say("validation.time.expected")
  const problem = isPendingDate(input) ? dateProblem(input.parts) : undefined
  return problem && say(problem.key, problem.params)
}

const typeText = ({ ast, input }: SchemaIssue.InvalidType, secret: boolean): IssueText => {
  if (input === undefined || AST.isString(ast)) return say("validation.empty")
  if (AST.isBoolean(ast)) return say("validation.not_a_valid", { type: "boolean" })
  if (AST.isNumber(ast)) return say("validation.number.expected", { actualValue: shown(input, secret) })
  const message = AST.isArrays(ast) ? optionsOf(ast.rest[0]) : undefined
  return say("validation.not_a_valid", message === undefined ? undefined : { type: "multiple", message })
}

const isEmail = (kind: Kind | undefined) =>
  kind?.leaves[0] !== undefined && typeOf(kind) === "string" && annotated(kind.leaves[0], "format") === "email"

const leafText = (issue: SchemaIssue.Issue, path: string, context: Context): IssueText => {
  if (Predicate.isTagged(issue, "MissingKey")) return say("validation.empty")
  if (Predicate.isTagged(issue, "InvalidType")) return pendingText(issue.input) ?? typeText(issue, context.secret)
  return say(Predicate.isTagged(issue, "InvalidValue") && isEmail(kindIn(context, path))
    ? "validation.email.invalid"
    : "validation.not_a_valid")
}

const isRedactedIssue = (issue: SchemaIssue.Issue): issue is SchemaIssue.Composite | SchemaIssue.Encoding =>
  (Predicate.isTagged(issue, "Composite") || Predicate.isTagged(issue, "Encoding"))
  && isDeclared(issue.ast, "effect/schema/Redacted")

const longer = (path: string, { path: more }: SchemaIssue.Pointer) =>
  more.reduce((around: string, key) => child(around, String(key)), path)

/** The issues right inside another one. */
const insideOf = (issue: SchemaIssue.Issue): ReadonlyArray<SchemaIssue.Issue> => {
  // Effect checks a `Schema.Redacted` without saying what failed inside it. Decoding the value it holds with the
  // schema inside tells.
  if (Predicate.isTagged(issue, "Composite") && isRedactedIssue(issue) && Redacted.isRedacted(issue.input)) {
    const { ast, input } = issue
    const inside = Schema.make<Schema.Codec<unknown>>(AST.isDeclaration(ast) ? ast.typeParameters[0]! : ast)
    const result = Schema.decodeUnknownResult(inside)(Redacted.value(input), parseOptions)
    if (Result.isFailure(result)) return [result.failure.issue]
  }
  if ("issues" in issue) return issue.issues
  return "issue" in issue ? [issue.issue] : []
}

/** The paths where the issue names a secret. Other members of a union got the same value there. */
const secretPaths = (issue: SchemaIssue.Issue, path: string): ReadonlyArray<string> => {
  if (isRedactedIssue(issue)) return [path]
  const at = Predicate.isTagged(issue, "Pointer") ? longer(path, issue) : path
  const inside = "issues" in issue ? issue.issues : "issue" in issue ? [issue.issue] : []
  return inside.flatMap((inner) => secretPaths(inner, at))
}

/** The `_tag` of the union at `path`, when the draft has none of its tags. */
const openTag = (context: Context, path: string): ValidationIssue | undefined => {
  const kind = kindIn(context, path)
  const tags = [...new Set(kind?.structs.flatMap(tagsOf))]
  if (kind?.type !== "union" || kind.leaves.length > 0 || tags.length === 0) return undefined
  const at = child(path, "_tag")
  const held = get(context.draft, at)
  if (tags.some((tag) => tag === held)) return undefined
  const text = held === undefined
    ? say("validation.empty")
    : say("validation.not_a_valid", { type: "select", message: tags.join(", ") })
  return { path: at, ...text }
}

/** A list that can grow and lacks some rows. Effect reports each of them on the path it would have. */
const missingRows = (path: string, context: Context): ReadonlyArray<ValidationIssue> | undefined => {
  const growing = (at: string) => {
    const kind = kindIn(context, at)
    return kind?.type === "array" && kind.list?.rest.length === 1 ? kind.list : undefined
  }
  const outer = path === "" ? undefined : growing(parentOf(path))
  const list = outer ?? growing(path)
  if (list === undefined) return undefined
  const at = outer === undefined ? path : parentOf(path)
  const held = get(context.draft, at)
  const length = outer !== undefined && Array.isArray(held) ? held.length : 0
  // One message for the list, however many rows it lacks.
  if (outer !== undefined && path !== child(at, String(length))) return []
  const required = list.elements.filter((row) => !kindOf(row).optional).length
  return [{ path: at, ...say("validation.empty"), rows: tooFewRows(Math.max(1, required), length) }]
}

/** What to say where no member of a union took the value. */
const unionText = ({ ast, input }: SchemaIssue.AnyOf, path: string, context: Context): KeyedText => {
  const message = optionsOf(ast)
  if (message !== undefined) return say("validation.not_a_valid", { type: "select", message })
  const kind = kindIn(context, path)
  if (kind === undefined || typeOf(kind) !== "number") return say("validation.not_a_valid")
  // A union with a `RedactedFromValue` fails here with no issue inside, so only its schema says it is secret.
  const secret = context.secret || membersOf(kind.source).some(isSecret)
  return say("validation.number.expected", { actualValue: shown(input, secret) })
}

const collect = (
  issue: SchemaIssue.Issue,
  path: string,
  override: IssueText | undefined,
  context: Context
): ReadonlyArray<ValidationIssue> => {
  // A secret is one value: whatever fails inside it belongs to its own path, and no message shows it, also
  // when another member of a union got the same value.
  const outer = context.secret ? undefined : around(path).find((name) => context.secrets.has(name))
  if (outer !== undefined) {
    return collect(issue, path, override, { ...context, secret: true }).map((found) => ({ ...found, path: outer }))
  }
  const text = override ?? written(issue, context.translation)
  const here = (otherwise: () => IssueText): ReadonlyArray<ValidationIssue> => [{ path, ...(text ?? otherwise()) }]
  if (Predicate.isTagged(issue, "AnyOf")) {
    const isClosed = issue.issues.length === 0
    // No errors inside: no branch applied, so what is wrong is the tag.
    const tag = isClosed ? openTag(context, path) : undefined
    if (tag !== undefined) return [text === undefined ? tag : { path: tag.path, ...text }]
    const known = text ?? pendingText(issue.input)
    return known !== undefined || isClosed || optionsOf(issue.ast) !== undefined
      ? here(() => known ?? unionText(issue, path, context))
      : issue.issues.flatMap((inner) => collect(inner, path, undefined, context))
  }
  if (Predicate.isTagged(issue, "Filter")) {
    const inside = { ...context, translation: translationIn(issue.filter.annotations) }
    return collect(issue.issue, path, text ?? checkText(issue, context.secret), inside)
  }
  if ("issue" in issue || "issues" in issue) {
    const at = Predicate.isTagged(issue, "Pointer") ? longer(path, issue) : path
    const inside = Predicate.isTagged(issue, "Encoding") ? { ...context, translation: {} } : context
    return insideOf(issue).flatMap((inner) => collect(inner, at, text, inside))
  }
  const rows = Predicate.isTagged(issue, "MissingKey") ? missingRows(path, context) : undefined
  return rows === undefined ? here(() => leafText(issue, path, context)) : rows.map((row) => ({ ...row, ...text }))
}

/**
 * Decodes drafts of `schema`: the value on success, otherwise language-independent issues formatted on read.
 */
export const issuesFor = <T, E>(
  schema: Schema.Codec<T, E>
): (draft: unknown) => Result.Result<T, ReadonlyArray<ValidationIssue>> => {
  const { ast } = schema
  const decode = Schema.decodeUnknownResult(schema)
  return (draft) =>
    Result.mapError(decode(candidate(schema, draft), parseOptions), ({ issue }) =>
      collect(issue, "", undefined, { ast, draft, secret: false, secrets: new Set(secretPaths(issue, "")), translation: {} }))
}
