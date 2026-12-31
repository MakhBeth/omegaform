/** What only a number can have wrong. */
import { Predicate, Schema, SchemaAST as AST } from "effect"
import { HalfNumber } from "./half.ts"
import { isLow, limitIn } from "./limits.ts"
import { endOf } from "./read.ts"
import { say, type Words } from "./words.ts"

export const isHalfNumber = Schema.is(HalfNumber)

export const numberWords: Words = {
  read: ({ filter, held, isSecret, kind, last }) => {
    const actual = (value: unknown) => ({ actualValue: isSecret === true ? "<redacted>" : String(value) })
    if (isHalfNumber(held)) return say("validation.number.expected", actual(held.text))
    const limit = filter && limitIn(filter)
    if (filter !== undefined && limit?.name === "Int") {
      return say("validation.integer.expected", actual(filter.input))
    }
    if (filter !== undefined && limit !== undefined && !limit.isDate && !limit.name.endsWith("Length")) {
      const { isAbove, isBelow, least, most } = limit
      if (isLow(limit, Number(filter.input))) {
        return say(least === 0 ? "validation.number.positive" : "validation.number.min", { minimum: least, isExclusive: isAbove })
      }
      if (most !== undefined) return say("validation.number.max", { maximum: most, isExclusive: isBelow })
    }
    const isType = Predicate.isTagged(last, "InvalidType") && last.input !== undefined && AST.isNumber(last.ast)
    const isUnion = Predicate.isTagged(last, "AnyOf") && kind?.leaves.some((leaf) => AST.isNumber(endOf(leaf))) === true
    return isType || isUnion ? say("validation.number.expected", actual(last.input)) : undefined
  },
  texts: {
    "form.increase": ({ label }) => `Increase ${label}`,
    "form.decrease": ({ label }) => `Decrease ${label}`,
    "validation.number.expected": "Enter a number",
    "validation.integer.expected": "Enter a whole number",
    "validation.number.min": ({ minimum, isExclusive }) =>
      isExclusive ? `Enter a number greater than ${minimum}` : `Enter ${minimum} or more`,
    "validation.number.max": ({ maximum, isExclusive }) =>
      isExclusive ? `Enter a number less than ${maximum}` : `Enter ${maximum} or less`,
    "validation.number.positive": ({ isExclusive }) => isExclusive ? "Enter a number greater than 0" : "Enter 0 or more"
  }
}
