/** What only a list of rows can have wrong: how many there are. */
import { Predicate } from "effect"
import { lengthIn, say, type Words } from "./words.ts"

export const rowsWords: Words = {
  read: (facts) => {
    const { held, kind, last } = facts
    if (kind?.list === undefined || kind.list.rest.length === 0) return undefined
    const length = lengthIn(facts)
    const count = Array.isArray(held) ? held.length : 0
    const tooFew = (minLength: number) => say("validation.rows.minLength", { minLength, missing: minLength - count })
    if (length !== undefined) {
      const { isLow, least, most } = length
      return isLow ? tooFew(least) : say("validation.rows.maxLength", { maxLength: most, extra: count - most })
    }
    if (!Predicate.isTagged(last, "MissingKey")) return undefined
    return tooFew(Math.max(1, kind.list.elements.length))
  },
  texts: {
    "validation.rows.minLength": ({ minLength, missing }) =>
      minLength === missing ? `Add at least ${minLength}` : `Add ${missing} more. You need at least ${minLength}`,
    "validation.rows.maxLength": ({ extra, maxLength }) => `Remove ${extra}. You can have up to ${maxLength}`
  }
}
