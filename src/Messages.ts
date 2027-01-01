/**
 * What a form says, by key. A page loads only the languages it names.
 *
 * **Example** (Italian, and English for the rest)
 *
 * ```ts
 * const italian = Messages.make({
 *   "validation.empty": "Inserisci un valore",
 *   "validation.string.minLength": ({ minLength }) => `Almeno ${minLength} caratteri`
 * })
 *
 * const messages = Messages.orElse(italian, Messages.english)
 * ```
 */
export { format, make, type Messages, nested, orElse } from "./form/dictionary.ts"
export { everything } from "./form/english.ts"
export { fromShared } from "./form/language.ts"
export { english } from "./form/messages.ts"
export type { MessageKey, MessageParams, Messages as Texts, Trans } from "./core/trans.ts"
