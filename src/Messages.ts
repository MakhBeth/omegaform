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
import { dual } from "effect/Function"
import * as Pipeable from "effect/Pipeable"
import { inEnglish, textOf } from "./core/messages.ts"
import { mergeTrans, resolveTrans, type Trans, type TransInput } from "./core/trans.ts"
import type { Issue } from "./Draft.ts"

export type { MessageKey, MessageParams, Messages as Texts, Trans } from "./core/trans.ts"

/** Texts by key. One that isn't there is left to `orElse`. */
export interface Messages extends Pipeable.Pipeable {
  readonly "~OmegaForm/Messages": Trans
}

const from = (trans: Trans): Messages => ({ "~OmegaForm/Messages": trans, ...Pipeable.Prototype })

/**
 * Messages from a dictionary, or from a function of an i18n library, which returns `undefined` for a key it lacks.
 *
 * @category constructors
 */
/* @__NO_SIDE_EFFECTS__ */
export function make(texts: TransInput): Messages {
  return from(resolveTrans(texts))
}

/**
 * What the checks of a schema say, in English.
 *
 * @category languages
 */
export const english: Messages = /* @__PURE__ */ from(inEnglish)

/**
 * `self`, and `that` for the keys it lacks.
 *
 * @category combinators
 */
/* @__NO_SIDE_EFFECTS__ */
export const orElse: {
  (that: Messages): (self: Messages) => Messages
  (self: Messages, that: Messages): Messages
} = dual(2, (self: Messages, that: Messages) =>
  from(mergeTrans(self["~OmegaForm/Messages"], that["~OmegaForm/Messages"])))

/**
 * What to say about an issue. A key without a text stays visible as the key.
 *
 * @category formatting
 */
export const format: {
  (issue: Issue): (self: Messages) => string
  (self: Messages, issue: Issue): string
} = dual(2, (self: Messages, issue: Issue) => textOf(issue, self["~OmegaForm/Messages"]))
