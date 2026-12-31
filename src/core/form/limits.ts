/** The limits of numbers and dates, as Effect's own checks hold them. */
import type { SchemaIssue } from "effect"
import { get } from "../path.ts"

export interface Limit {
  readonly name: string
  readonly isDate: boolean
  readonly least: unknown
  readonly most: unknown
  readonly isAbove: boolean
  readonly isBelow: boolean
}

/** The limits in a check of Effect's own. */
export const limitIn = ({ filter }: SchemaIssue.Filter): Limit => {
  const meta = get(filter.annotations, "representation")
  const of = (name: string) => get(meta, `payload.${name}`)
  const [, name = "", date] = /is(.*?)(Date)?$/.exec(String(get(meta, "id"))) ?? []
  const either = (limit: string) => of(`exclusive${limit}`) === true || of(limit.toLowerCase()) === undefined
  return {
    name,
    isDate: date !== undefined,
    least: of("minimum") ?? of("minLength") ?? of("exclusiveMinimum"),
    most: of("maximum") ?? of("maxLength") ?? of("exclusiveMaximum"),
    isAbove: either("Minimum"),
    isBelow: either("Maximum")
  }
}

/** Whether a value broke the lower limit of the two. */
export const isLow = (
  { isAbove, least, most }: Limit,
  value: number,
  of: (limit: unknown) => number = Number
): boolean =>
  least !== undefined && (most === undefined || (isAbove ? value <= of(least) : value < of(least)))
