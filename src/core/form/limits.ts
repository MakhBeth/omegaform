/** The limits of numbers and dates, as Effect's own checks hold them. */
import { Predicate, type SchemaAST as AST } from "effect"
import type { Checks } from "../number.ts"
import { get } from "../path.ts"
import { endOf, type Kind } from "./read.ts"

export interface Limit {
  readonly name: string
  readonly isDate: boolean
  readonly least: unknown
  readonly most: unknown
  readonly isAbove: boolean
  readonly isBelow: boolean
}

/** The limits in a check of Effect's own. */
export const limitIn = ({ filter }: { readonly filter: AST.Filter<never> }): Limit => {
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

const filtersIn = (check: AST.Check<never>): ReadonlyArray<AST.Filter<never>> =>
  Predicate.isTagged(check, "FilterGroup") ? check.checks.flatMap(filtersIn) : [check]

/** The limits in every check on the value a form edits. */
const limitsAt = (kind: Kind | undefined): ReadonlyArray<Limit> =>
  (endOf(kind?.leaves[0] ?? []).checks ?? []).flatMap(filtersIn).map((filter) => limitIn({ filter }))

const lengthsOf = (kind: Kind | undefined, limit: "least" | "most"): ReadonlyArray<number> =>
  limitsAt(kind).flatMap(({ name, [limit]: length }) =>
    name.endsWith("Length") && Predicate.isNumber(length) ? [length] : []
  )

/** How long a text may be, and `Infinity` when nothing says so. */
export const longest = (kind: Kind | undefined): number => Math.min(...lengthsOf(kind, "most"))

/** How long a text has to be, and `-Infinity` when nothing says so. */
export const shortest = (kind: Kind | undefined): number => Math.max(...lengthsOf(kind, "least"))

/** What the checks say about a number. Every check applies, so the strongest one is the limit. */
export const numbersOf = (kind: Kind | undefined): Checks => {
  const limits = limitsAt(kind)
  const strongest = (
    select: (...values: Array<number>) => number,
    of: (limit: Limit) => readonly [limit: unknown, isExclusive: boolean],
    isExclusive: boolean
  ) => {
    const found = limits.map(of).flatMap(([limit, excludes]) =>
      excludes === isExclusive && Predicate.isNumber(limit) ? [limit] : []
    )
    return found.length === 0 ? undefined : select(...found)
  }
  const least = ({ isAbove, least }: Limit) => [least, isAbove] as const
  const most = ({ isBelow, most }: Limit) => [most, isBelow] as const
  return {
    integer: limits.some(({ name }) => name === "Int"),
    minimum: strongest(Math.max, least, false),
    exclusiveMinimum: strongest(Math.max, least, true),
    maximum: strongest(Math.min, most, false),
    exclusiveMaximum: strongest(Math.min, most, true)
  }
}
