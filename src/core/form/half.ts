/** Half a number, date or time, such as `1,`. It sits in the draft, so the schema refuses it. */
import { Predicate, Schema } from "effect"
import { DateParts } from "../date.ts"

export const HalfNumber = Schema.TaggedStruct("PendingNumber", { text: Schema.String })
export const HalfTime = Schema.TaggedStruct("PendingTime", { text: Schema.String })
export const HalfDate = Schema.TaggedStruct("PendingDate", { parts: DateParts })

const texts = { PendingNumber: "text", PendingTime: "text", PendingDate: "parts" }

/** Whether a value is half of one. A struct of the schema may have the same tag. */
export const isHalf = (value: unknown): boolean =>
  Object.entries(texts).some(([tag, field]) => Predicate.isTagged(value, tag) && field in value)
