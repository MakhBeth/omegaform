// Hours, then minutes after a separator or right next to them, then am or pm. Seconds only when they are zero.
const written = /^(\d{1,2})(?:(?:[:.,h]|\s+)(\d{2})(?::00)?|(\d{2})|h)?\s*(?:([ap])\.?\s?m\.?)?$/i

const hourOf = (hour: number, half: string | undefined): number | undefined => {
  if (half === undefined) return hour <= 24 ? hour : undefined
  if (half === "a") return hour <= 12 ? hour % 12 : undefined
  if (hour < 1 || hour > 23) return undefined
  return hour < 12 ? hour + 12 : hour
}

const twoDigits = (value: number) => String(value).padStart(2, "0")

/** `HH:mm`, or `undefined` for text that isn't a time or may be more than one. */
export const parseTime = (text: string): string | undefined => {
  const found = written.exec(text.trim())
  if (found === null) return undefined
  const [, hours, separate = "0", joined = separate, half] = found
  const hour = hourOf(Number(hours), half?.toLowerCase())
  const minute = Number(joined)
  if (hour === undefined || minute > 59 || (hour === 24 && minute > 0)) return undefined
  return `${twoDigits(hour % 24)}:${twoDigits(minute)}`
}
