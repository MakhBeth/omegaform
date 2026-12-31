/** Texts by key. */
import type { Schema } from "effect"
import { dual } from "effect/Function"
import * as Pipeable from "effect/Pipeable"
import type { ValidationIssue } from "../core/issue.ts"
import { mergeTrans, resolveTrans, type Trans, type TransInput } from "../core/trans.ts"
import type { Spec } from "./form.ts"

/** What texts that change are read from. */
export interface Now {
  /** The `trans` in the props of the form. */
  readonly trans: TransInput | undefined
  readonly reads: {}
}

/** Texts that change while a form is open. */
export interface Live {
  /** What the form takes and reads for them. */
  readonly props: Schema.Struct.Fields
  readonly reads: {}
  readonly at: (now: Now) => Trans
  /** Gives them to a form. It comes along, so that other texts don't load it. */
  readonly tell: (form: Spec, messages: Messages<unknown>) => Spec
}

/**
 * Texts by key. One that isn't there is left to `orElse`. An `R` is what the page needs above the form to have them.
 */
export interface Messages<out R = never> extends Pipeable.Pipeable {
  readonly "~OmegaForm/Messages": Trans
  readonly live?: Live | undefined
  readonly "~R"?: (_: never) => R
}

const from = (trans: Trans): Messages => ({ "~OmegaForm/Messages": trans, ...Pipeable.Prototype })

export const fromLive = (trans: Trans, live: Live | undefined): Messages => ({ ...from(trans), live })

/**
 * Messages from a dictionary, or from a function of an i18n library, which returns `undefined` for a key it lacks.
 *
 * @category constructors
 */
/* @__NO_SIDE_EFFECTS__ */
export function make(texts: TransInput): Messages {
  return from(resolveTrans(texts))
}

const at = (self: Messages, now: Now) => self.live?.at(now) ?? self["~OmegaForm/Messages"]

/**
 * `self`, and `that` for the keys it lacks.
 *
 * @category combinators
 */
/* @__NO_SIDE_EFFECTS__ */
export const orElse: {
  <R2>(that: Messages<R2>): <R>(self: Messages<R>) => Messages<R | R2>
  <R, R2>(self: Messages<R>, that: Messages<R2>): Messages<R | R2>
} = dual(2, (self: Messages, that: Messages) => {
  const live = self.live ?? that.live
  return fromLive(
    mergeTrans(self["~OmegaForm/Messages"], that["~OmegaForm/Messages"]),
    live && {
      tell: live.tell,
      props: { ...that.live?.props, ...self.live?.props },
      reads: { ...that.live?.reads, ...self.live?.reads },
      at: (now) => mergeTrans(at(self, now), at(that, now))
    }
  )
})

const general = "general.fields."

const labelledIn = (name: string, trans: Trans): Trans => (key, params) => {
  const own = key.startsWith(general) ? trans(`${name}.fields.${key.slice(general.length)}`) : undefined
  return own ?? trans(key, params)
}

/**
 * Looks for the labels of a form under a name of its own first: with `"signup"`, the label of `email` is
 * `signup.fields.email`, and `general.fields.email` when that isn't there.
 *
 * **Example** (One dictionary for many forms)
 *
 * ```ts
 * const SignupForm = Form.make("SignupForm", Signup).pipe(
 *   Form.withMessages(Messages.nested(italian, "signup"))
 * )
 * ```
 *
 * @category combinators
 */
/* @__NO_SIDE_EFFECTS__ */
export const nested: {
  (name: string): <R>(self: Messages<R>) => Messages<R>
  <R>(self: Messages<R>, name: string): Messages<R>
} = dual(2, ({ live, "~OmegaForm/Messages": trans }: Messages, name: string) =>
  fromLive(labelledIn(name, trans), live && { ...live, at: (now) => labelledIn(name, live.at(now)) }))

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
