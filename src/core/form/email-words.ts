/** What only an email address can have wrong. */
import { Predicate } from "effect"
import { noteOf } from "./read.ts"
import { lengthIn, say, type Words } from "./words.ts"

export const emailWords: Words = {
  read: (facts) => {
    const isEmail = noteOf(facts.kind?.leaves[0] ?? [], "format") === "email"
    return isEmail && Predicate.isTagged(facts.last, "InvalidValue") && lengthIn(facts) === undefined
      ? say("validation.email.invalid")
      : undefined
  },
  texts: { "validation.email.invalid": "Enter an email address like name@example.com" }
}
