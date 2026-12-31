/** Texts by key. */
import { dual } from "effect/Function"
import * as Pipeable from "effect/Pipeable"
import type { ValidationIssue } from "../core/issue.ts"
import { mergeTrans, resolveTrans, type Trans, type TransInput } from "../core/trans.ts"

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
  (issue: ValidationIssue): (self: Messages) => string
  (self: Messages, issue: ValidationIssue): string
} = dual(2, (self: Messages, issue: ValidationIssue) => {
  const { "~OmegaForm/Messages": trans } = self
  const text = issue.key === undefined ? undefined : trans(issue.key, issue.params)
  return text ?? ("message" in issue ? issue.message : issue.key)
})
