import { Predicate } from "effect"

export type Params = Readonly<Record<string, unknown>>

/** Turns a message key and its parameters into text. `undefined` leaves the text of the base, or the default. */
export type Trans = (key: string, params?: Params) => string | undefined

export interface MessageParams {
  readonly "form.includes_error": Record<never, never>
  readonly "form.saving": Record<never, never>
  readonly "form.optional": Record<never, never>
  /** `row` counts from 1. */
  readonly "form.row_removed": { readonly row: number; readonly left: number }
  /** How the summary names a field in a row. `row` is `"2.1"` for the first row in the second one. */
  readonly "form.row_label": { readonly label: string; readonly row: string }
  readonly "form.add_row": Record<never, never>
  readonly "form.add_section": { readonly label: string }
  readonly "form.remove_part": Record<never, never>
  /** `row` counts from 1. */
  readonly "form.row_title": { readonly label: string; readonly row: number }
  readonly "form.decimal_separator": Record<never, never>
  readonly "form.increase": { readonly label: string }
  readonly "form.decrease": { readonly label: string }
  readonly "form.yes": Record<never, never>
  readonly "form.no": Record<never, never>
  readonly "form.empty": Record<never, never>
  readonly "form.clear": { readonly label: string }
  readonly "form.remove": { readonly label: string }
  readonly "form.removed": Record<never, never>
  readonly "form.no_match": Record<never, never>
  readonly "form.close": Record<never, never>
  readonly "form.day": Record<never, never>
  readonly "form.month": Record<never, never>
  readonly "form.year": Record<never, never>
  readonly "validation.empty": Record<never, never>
  /** For a password or a file, which a page drawn again after a post never gets back. */
  readonly "validation.again": Record<never, never>
  readonly "validation.not_a_valid": { readonly type?: string | undefined; readonly message?: string | undefined }
  readonly "validation.number.expected": { readonly actualValue: string }
  readonly "validation.integer.expected": { readonly actualValue: string }
  readonly "validation.number.min": { readonly minimum: number; readonly isExclusive: boolean }
  readonly "validation.number.max": { readonly maximum: number; readonly isExclusive: boolean }
  readonly "validation.number.positive": { readonly minimum: number; readonly isExclusive: boolean }
  readonly "validation.string.minLength": { readonly minLength: number }
  readonly "validation.string.maxLength": { readonly maxLength: number }
  readonly "validation.array.minLength": { readonly minLength: number }
  readonly "validation.array.maxLength": { readonly maxLength: number }
  /** For a list drawn as rows, with the number still to add or to take out. */
  readonly "validation.rows.minLength": { readonly minLength: number; readonly missing: number }
  readonly "validation.rows.maxLength": { readonly maxLength: number; readonly extra: number }
  readonly "validation.date.missing": { readonly day: boolean; readonly month: boolean; readonly year: boolean }
  readonly "validation.date.day": { readonly last: number }
  readonly "validation.date.month": Record<never, never>
  readonly "validation.date.year": Record<never, never>
  /** `YYYY-MM-DD`. */
  readonly "validation.date.min": { readonly minimum: string; readonly isExclusive: boolean }
  readonly "validation.date.max": { readonly maximum: string; readonly isExclusive: boolean }
  readonly "validation.time.expected": Record<never, never>
  readonly "validation.email.invalid": Record<never, never>
}

export type MessageKey = keyof MessageParams

export type ValidationKey = Extract<MessageKey, `validation.${string}`>

export type ErrorKey = `${string}.errors.${string}`

/**
 * Form messages and labels by key. Label keys have no row numbers, and every form reads the `general` namespace. The
 * keys with `.errors.` are for the errors of `Rejected` and the messages a schema writes.
 *
 * @example
 * ```ts
 * {
 *   "form.optional": "opzionale",
 *   "form.clear": ({ label }) => `Svuota ${label}`,
 *   "signup.fields.name": "Nome",
 *   "general.fields.people.city": "Città",
 *   "signup.errors.taken": ({ email }) => `${email} ha già un account`
 * }
 * ```
 */
export type Messages = {
  readonly [K in MessageKey]?:
    keyof MessageParams[K] extends never
      ? string
      // `undefined` leaves the text to the messages after these.
      : string | ((params: MessageParams[K]) => string | undefined)
} & {
  readonly [key: `${string}.fields.${string}`]: string | undefined
} & {
  readonly [key: ErrorKey]:
    | string
    | ((params: Readonly<Record<string, string | number>>) => string)
    | undefined
} & {
  /** Not a message: it keeps a `{ from, texts }` from passing as messages. */
  readonly texts?: string
}

// `Schema.TemplateLiteral` says the same, and adds 1.2 kB gzipped to every app.
export const isErrorKey = (key: string): key is ErrorKey => key.includes(".errors.")

/** Either a translator function (for i18n libraries) or a typed dictionary of overrides. */
export type TransInput = Trans | Messages

export function resolveTrans(input: TransInput): Trans
export function resolveTrans(input: TransInput | undefined): Trans | undefined
export function resolveTrans(input: TransInput | undefined): Trans | undefined {
  if (input === undefined || Predicate.isFunction(input)) return input
  return (key, params) => {
    // SAFETY: the key was just found in it.
    const entry: unknown = Object.hasOwn(input, key) ? input[key as keyof Messages] : undefined
    if (Predicate.isString(entry)) return entry
    if (Predicate.isFunction(entry)) {
      // SAFETY: `Messages` only permits functions taking the key's params object and returning text or `undefined`.
      return (entry as (params: Params) => string | undefined)(params ?? {})
    }
    return undefined
  }
}

export function mergeTrans(override: Trans | undefined, base: Trans): Trans
export function mergeTrans(override: Trans | undefined, base: Trans | undefined): Trans | undefined
export function mergeTrans(override: Trans | undefined, base: Trans | undefined): Trans | undefined {
  if (override === undefined || base === undefined) return override ?? base
  return (key, params) => override(key, params) ?? base(key, params)
}
