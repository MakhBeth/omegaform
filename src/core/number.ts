import { Predicate } from "effect"

export interface Limits {
  readonly min: number | undefined
  readonly max: number | undefined
  readonly step: number
  readonly largeStep: number
}

export const parseNumber = (text: string): number | undefined => {
  const trimmed = text.trim()
  if (!/^-?(\d+([.,]\d+)?|[.,]\d+)$/.test(trimmed)) return undefined
  const value = Number(trimmed.replace(",", "."))
  return Number.isFinite(value) ? value : undefined
}

// `String` writes exponents for very large and very small numbers. Shared, as setting up a formatter is slow.
// Always `en-US`, for a `.` and the digits `parseNumber` reads: people see the `separator` of the translation.
const plain = new Intl.NumberFormat("en-US", { useGrouping: false, maximumSignificantDigits: 21 })

export const formatNumber = (value: number, separator: string): string => plain.format(value).replace(".", separator)

// `toFixed` takes 100 at most.
const decimals = (value: number): number => Math.min(formatNumber(value, ".").split(".")[1]?.length ?? 0, 100)

// Rounded to the decimals of its terms, so that 0.1 + 0.2 is 0.3.
const sum = (a: number, b: number): number => Number((a + b).toFixed(Math.max(decimals(a), decimals(b))))

/** A number a control can show. */
export const finiteIn = (value: unknown): number | undefined =>
  Predicate.isNumber(value) && Number.isFinite(value) ? value : undefined

/** The checks of a schema on a number. */
export interface Checks {
  readonly integer: boolean
  readonly minimum?: number | undefined
  readonly maximum?: number | undefined
  readonly exclusiveMinimum?: number | undefined
  readonly exclusiveMaximum?: number | undefined
}

const strongest = (select: (...values: Array<number>) => number, ...limits: ReadonlyArray<number | undefined>) => {
  const found = limits.filter((limit) => limit !== undefined)
  return found.length === 0 ? undefined : select(...found)
}

export const limitsOf = (
  { exclusiveMaximum: below, exclusiveMinimum: above, integer, maximum, minimum }: Checks,
  options: { readonly [K in "min" | "max" | "step"]?: number | undefined }
): Limits => {
  const step = options.step ?? 1
  return {
    min: options.min
      ?? strongest(Math.max, minimum, integer && above !== undefined ? Math.floor(above) + 1 : above),
    max: options.max
      ?? strongest(Math.min, maximum, integer && below !== undefined ? Math.ceil(below) - 1 : below),
    step,
    largeStep: Number((step * 10).toFixed(decimals(step)))
  }
}

/** The value `by` away, within the limits. One already at or past the limit it is heading for stays. */
export const stepNumber = (value: number | undefined, by: number, { max, min }: Limits): number => {
  const limit = by > 0 ? max : min
  if (value !== undefined && limit !== undefined && (by > 0 ? value >= limit : value <= limit)) return value
  return Math.min(Math.max(sum(value ?? 0, by), min ?? -Infinity), max ?? Infinity)
}
