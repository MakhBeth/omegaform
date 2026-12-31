/** What only a time can have wrong. */
import { Schema } from "effect"
import { HalfTime } from "./half.ts"
import { say, type Words } from "./words.ts"

export const isHalfTime = Schema.is(HalfTime)

export const timeWords: Words = {
  read: ({ held }) => isHalfTime(held) ? say("validation.time.expected") : undefined,
  texts: { "validation.time.expected": "Enter a time like 14:30" }
}
