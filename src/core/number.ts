import type { NumberMeta } from "./meta.ts"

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
const plain = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 20 })

export const formatNumber = (value: number, separator: string): string => plain.format(value).replace(".", separator)

const decimals = (value: number): number => formatNumber(value, ".").split(".")[1]?.length ?? 0

// Rounded to the decimals of its terms, so that 0.1 + 0.2 is 0.3.
const sum = (a: number, b: number): number => Number((a + b).toFixed(Math.max(decimals(a), decimals(b))))

const strongest = (select: (...values: Array<number>) => number, ...limits: ReadonlyArray<number | undefined>) => {
  const found = limits.filter((limit) => limit !== undefined)
  return found.length === 0 ? undefined : select(...found)
}

export const limitsOf = (
  meta: NumberMeta | undefined,
  options: { readonly [K in keyof Limits]?: number | undefined }
): Limits => {
  const step = options.step ?? 1
  const bounds = (above: number | undefined, below: number | undefined) => ({
    min: options.min ?? strongest(Math.max, meta?.minimum, above),
    max: options.max ?? strongest(Math.min, meta?.maximum, below)
  })
  const above = meta?.exclusiveMinimum
  const below = meta?.exclusiveMaximum
  const inside = bounds(
    above === undefined ? undefined : meta?.integer ? Math.floor(above) + 1 : sum(above, step),
    below === undefined ? undefined : meta?.integer ? Math.ceil(below) - 1 : sum(below, -step)
  )
  const crossed = inside.min !== undefined && inside.max !== undefined && inside.min > inside.max
  return {
    // Exclusive limits closer than a step leave no room inside, so the schema's own bounds guide instead.
    ...(crossed ? bounds(above, below) : inside),
    step,
    largeStep: options.largeStep ?? Number((step * 10).toFixed(decimals(step)))
  }
}

/** Read before any step: `> -1` takes `-0.5`, although the lowest value to step to is 0. */
export const takesNegatives = (meta: NumberMeta | undefined, min: number | undefined): boolean => {
  if (min !== undefined) return min < 0
  const { exclusiveMinimum: above, integer, minimum } = meta ?? {}
  return (minimum === undefined || (integer ? Math.ceil(minimum) : minimum) < 0)
    && (above === undefined || (integer ? Math.floor(above) + 1 : above) < 0)
}

/** The value `by` away, within the limits. One already at or past the limit it is heading for stays. */
export const stepNumber = (value: number | undefined, by: number, { max, min }: Limits): number => {
  const limit = by > 0 ? max : min
  if (value !== undefined && limit !== undefined && (by > 0 ? value >= limit : value <= limit)) return value
  return Math.min(Math.max(sum(value ?? 0, by), min ?? -Infinity), max ?? Infinity)
}
