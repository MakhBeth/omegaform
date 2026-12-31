/** What only a date can have wrong, and the text of a date as `Date` reads it the same everywhere. */
import { Exit, Predicate, Schema, type SchemaAST as AST, SchemaGetter, SchemaTransformation } from "effect"
import { type DatePart, dateProblem, DateParts, hasTime, readDate, writeDate } from "../date.ts"
import { hiddenIn, isDate } from "./draft.ts"
import { HalfDate } from "./half.ts"
import { isLow, limitIn } from "./limits.ts"
import { isOwn, type Kind } from "./read.ts"
import { say, type Words } from "./words.ts"

export const dateParts: ReadonlyArray<DatePart> = ["day", "month", "year"]

export const isHalfDate = Schema.is(HalfDate)

/** Whether the text of a date goes through a decoding step as it is. */
const passesTextOn = ({ transformation }: AST.Link): boolean => {
  if (!SchemaTransformation.isTransformation(transformation)) return false
  const { decode } = transformation
  if (Predicate.isTagged(decode, "Passthrough")) return true
  // The one of Effect's defaults.
  if (!Predicate.isTagged(decode, "TransformOptionalEffect")) return false
  const sample = "2024-02-31"
  const step = Schema.Unknown.pipe(Schema.decodeTo(Schema.Unknown, { decode, encode: SchemaGetter.passthrough() }))
  const exit = Schema.decodeExit(Schema.make<Schema.Codec<unknown>>(step.ast))(sample)
  return Exit.isSuccess(exit) && exit.value === sample
}

/** Whether the text is the one of `Schema.DateFromString`. One with a format of its own is its schema's. */
export const isIso = (leaf: ReadonlyArray<AST.AST>): boolean => {
  const startOf = ({ encoding }: AST.AST) =>
    encoding?.findLastIndex(({ transformation }) => transformation === SchemaTransformation.dateFromString) ?? -1
  const isHidden = (step: AST.AST) => {
    const hidden = hiddenIn(step)
    return hidden.length > 0 && hidden.every((member) => isIso([member]))
  }
  return leaf.some((step) => startOf(step) >= 0 || isHidden(step))
    && leaf.every((step) => isOwn(step, "Redacted") || (step.encoding ?? []).slice(startOf(step) + 1).every(passesTextOn))
}

/** Text on a date as the text `Date` reads the same everywhere, or as half a date when the day doesn't exist. */
export const readDay = (value: unknown, { leaves: [leaf = []] }: Kind): unknown => {
  if (!Predicate.isString(value) || !isIso(leaf)) return value
  const parts = readDate(value)
  if (dateProblem(parts) !== undefined) return HalfDate.make({ parts })
  return hasTime(value) ? value : writeDate(parts)
}

const isParts = Schema.is(DateParts)

/** What to show of a date. What was typed stays while it says the value: `05` isn't rewritten as `5`. */
export const shownDate = (value: unknown, typed: unknown): DateParts => {
  if (isHalfDate(value)) return value.parts
  if (!Predicate.isString(value)) return { day: "", month: "", year: "" }
  return isParts(typed) && writeDate(typed) === value ? typed : readDate(value)
}

const longDate = /* @__PURE__ */ new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC"
})

const spoken = (day: string) => longDate.format(new Date(day))

const listed = (parts: ReadonlyArray<string>) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`

// People type a day, which is its midnight in UTC: with a limit at noon, that day is too early for a minimum and
// early enough for a maximum.
const dayOf = (limit: unknown) => {
  const [day, time] = String(limit).split("T")
  return { day, isMidnight: time === "00:00:00.000Z" }
}

export const dateWords: Words = {
  read: ({ filter, held, kind }) => {
    // A page can also start with a day that doesn't exist. Text that is no date at all isn't half of one.
    const isText = Predicate.isString(held) && kind?.leaves.some((leaf) => leaf.some(isDate)) === true
    const parts = isHalfDate(held) ? held.parts : isText ? readDate(held) : undefined
    const problem = parts && (isHalfDate(held) || parts.year !== "") ? dateProblem(parts) : undefined
    if (problem !== undefined) return say(problem.key, problem.params)
    const limit = filter && limitIn(filter)
    if (filter === undefined || limit === undefined || !limit.isDate) return undefined
    const isEarly = isLow(limit, Number(filter.input), (least) => Date.parse(String(least)))
    const { day, isMidnight } = dayOf(isEarly ? limit.least : limit.most)
    return isEarly
      ? say("validation.date.min", { minimum: day, isExclusive: limit.isAbove || !isMidnight })
      : say("validation.date.max", { maximum: day, isExclusive: limit.isBelow && isMidnight })
  },
  texts: {
    "form.day": "Day",
    "form.month": "Month",
    "form.year": "Year",
    "validation.date.missing": (missing) =>
      `Enter ${listed(dateParts.flatMap((part) => missing[part] ? [`the ${part}`] : []))}`,
    "validation.date.day": ({ last }) => `Enter a day from 1 to ${last}`,
    "validation.date.month": "Enter the month as a number from 1 to 12",
    "validation.date.year": "Enter the year with 4 digits",
    "validation.date.min": ({ minimum, isExclusive }) =>
      isExclusive ? `Enter a date after ${spoken(minimum)}` : `Enter ${spoken(minimum)} or later`,
    "validation.date.max": ({ maximum, isExclusive }) =>
      isExclusive ? `Enter a date before ${spoken(maximum)}` : `Enter ${spoken(maximum)} or earlier`
  }
}
