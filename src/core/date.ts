import { Array as Arr, Schema } from "effect"
import type { Params } from "./trans.ts"

/** What was typed of a date, one text for each part. */
export const DateParts = Schema.Struct({ day: Schema.String, month: Schema.String, year: Schema.String })
export type DateParts = typeof DateParts.Type
export type DatePart = keyof DateParts

const PendingDate = Schema.TaggedStruct("PendingDate", { parts: DateParts })
export type PendingDate = typeof PendingDate.Type

/** A date that is incomplete or doesn't exist, as typed. */
export const pendingDate = (parts: DateParts): PendingDate => PendingDate.make({ parts })

export const isPendingDate = Schema.is(PendingDate)

const PendingTime = Schema.TaggedStruct("PendingTime", { text: Schema.String })
export type PendingTime = typeof PendingTime.Type

/** Text that isn't a time, as typed. */
export const pendingTime = (text: string): PendingTime => PendingTime.make({ text })

export const isPendingTime = Schema.is(PendingTime)

export interface DateProblem {
  readonly key: "validation.date.missing" | "validation.date.day" | "validation.date.month" | "validation.date.year"
  readonly params?: Params
  /** The parts to fix. */
  readonly parts: ReadonlyArray<DatePart>
}

const names: ReadonlyArray<DatePart> = ["day", "month", "year"]

const lastDay = (year: number, month: number): number => {
  const date = new Date(0)
  // `Date.UTC` would move the years below 100 to the 1900s.
  date.setUTCFullYear(year, month, 0)
  return date.getUTCDate()
}

const upTo = (text: string, last: number) => /^\d{1,2}$/.test(text) && Number(text) >= 1 && Number(text) <= last

const trimmed = ({ day, month, year }: DateParts): DateParts => ({
  day: day.trim(),
  month: month.trim(),
  year: year.trim()
})

/** What to fix first, or `undefined` when the date exists. */
export const dateProblem = (typed: DateParts): DateProblem | undefined => {
  const parts = trimmed(typed)
  const missing = Arr.filter(names, (name) => parts[name] === "")
  if (missing.length > 0) {
    const params = { day: parts.day === "", month: parts.month === "", year: parts.year === "" }
    return { key: "validation.date.missing", params, parts: missing }
  }
  if (!upTo(parts.month, 12)) return { key: "validation.date.month", parts: ["month"] }
  if (!/^\d{4}$/.test(parts.year)) return { key: "validation.date.year", parts: ["year"] }
  const last = lastDay(Number(parts.year), Number(parts.month))
  return upTo(parts.day, last) ? undefined : { key: "validation.date.day", params: { last }, parts: ["day"] }
}

/** `YYYY-MM-DD`, or `undefined` when there is a problem. */
export const writeDate = (typed: DateParts): string | undefined => {
  if (dateProblem(typed) !== undefined) return undefined
  const { day, month, year } = trimmed(typed)
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
}

const isoDate = /^(\d{4})-(\d{1,2})(?:-(\d{1,2})(T.*)?)?$/

const unpadded = (digits: string) => digits.replace(/^0(?=\d)/, "")

/** Without leading zeros in day and month. Text that isn't a date goes whole in `day`. */
export const readDate = (text: string): DateParts => {
  const [, year, month, day = "", time] = isoDate.exec(text) ?? []
  const unreadable = time !== undefined && Number.isNaN(Date.parse(text))
  return year === undefined || month === undefined || unreadable
    ? { day: text, month: "", year: "" }
    : { day: unpadded(day), month: unpadded(month), year }
}

/** Whether the text of a date has a time after it. */
export const hasTime = (text: string): boolean => isoDate.exec(text)?.[4] !== undefined
