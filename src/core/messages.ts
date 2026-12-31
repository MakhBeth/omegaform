import { Predicate, Result, type Schema } from "effect"
import { type FieldError, issuesFor, type ValidationIssue } from "./check.ts"
import {
  type ErrorKey,
  mergeTrans,
  type Params,
  resolveTrans,
  type Trans,
  type TransInput,
  type ValidationKey
} from "./trans.ts"

/** An error of the server. With a `key`, `trans` can translate its message: `.errors.` keeps it apart from our own. */
export interface ServerError extends FieldError {
  readonly key?: ErrorKey
  readonly params?: Readonly<Record<string, string | number>>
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

/** What each check says in English. */
export const inEnglish: Trans = (key, params) =>
  // SAFETY: the key was just found in it.
  Object.hasOwn(english, key) ? english[key as ValidationKey](params ?? {}) : undefined

/** What `trans` says about an issue, with `asRows` when the list is drawn as rows. Without a text, the key. */
export const textOf = (issue: ValidationIssue, trans: Trans, asRows = false): string => {
  if ("message" in issue) return (issue.key === undefined ? undefined : trans(issue.key, issue.params)) ?? issue.message
  const { key, params } = asRows && issue.rows !== undefined ? issue.rows : issue
  return trans(key, params) ?? key
}

/** The same, in English where `trans` has nothing to say. */
export const formatIssue = (issue: ValidationIssue, trans?: Trans, asRows = false): FieldError => ({
  path: issue.path,
  message: textOf(issue, mergeTrans(trans, inEnglish), asRows)
})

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
