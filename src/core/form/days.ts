/** A day that doesn't exist is no value: `Date` turns 31 February into 2 March, and a form never saves another day. */
import { Predicate, type SchemaAST as AST } from "effect"
import { isDate } from "./draft.ts"
import { HalfDate } from "./half.ts"
import { mapLeaves } from "./walk.ts"

/**
 * A text that starts with a day, as `Date` reads it the same everywhere: it takes `2024-1-5` for the local midnight.
 * A day that doesn't exist becomes half a date, which the schema refuses: `Date` turns 31 February into 2 March. Other
 * texts are the schema's.
 */
export const dayIn = (text: string): unknown => {
  const [, year, month = "", day = "", time] = /^(\d{4})-(\d\d?)-(\d\d?)(?!\d)(.*)/.exec(text) ?? []
  if (year === undefined) return text
  const whole = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  return new Date(whole).getUTCDate() === Number(day)
    ? `${whole}${time}`
    : HalfDate.make({ parts: { day: `${Number(day)}`, month: `${Number(month)}`, year } })
}

/** `value` with each of its days as `dayIn` reads it. */
export const wholeDays = (ast: AST.AST, value: unknown): unknown =>
  mapLeaves(ast, value, (held, { leaves }) =>
    Predicate.isString(held) && leaves.some((leaf) => leaf.some(isDate)) ? dayIn(held) : held)
