/** Half a number, date or time, such as `1,`. It sits in the draft, so the schema refuses it. */
import { Predicate, Schema } from "effect"
import { remove, set } from "../path.ts"

/** A date that is incomplete or doesn't exist, in the parts people type. The schema refuses it. */
export const HalfDate = Schema.TaggedStruct("PendingDate", {
  parts: Schema.Struct({ day: Schema.String, month: Schema.String, year: Schema.String })
})

export const HalfNumber = Schema.TaggedStruct("PendingNumber", { text: Schema.String })
export const HalfTime = Schema.TaggedStruct("PendingTime", { text: Schema.String })

const texts = { PendingNumber: "text", PendingTime: "text", PendingDate: "parts" }

/** Whether a value is half of one. A struct of the schema may have the same tag. */
export const isHalf = (value: unknown): boolean =>
  Object.entries(texts).some(([tag, field]) => Predicate.isTagged(value, tag) && field in value)

/** The values as a page reads them: a date or a time that isn't one yet counts as empty. */
export const withoutHalf = (value: unknown): unknown => {
  if (isHalf(value)) return Predicate.isTagged(value, "PendingNumber") ? value : undefined
  if (!Predicate.isObject(value) && !Array.isArray(value)) return value
  return Object.entries(value).reduce((made: unknown, [name, held]) => {
    const next = withoutHalf(held)
    if (Object.is(next, held)) return made
    // A row keeps its place.
    return next === undefined && !Array.isArray(value) ? remove(made, name) : set(made, name, next)
  }, value)
}
