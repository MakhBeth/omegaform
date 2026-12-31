import { Effect, Schema } from "effect"
import { isErrorKey } from "../core/trans.ts"

export const Errors = Schema.Array(Schema.Struct({
  path: Schema.String,
  /** What people read, unless `trans` has a text for `key`. */
  message: Schema.String,
  /** Looked up in `trans`, for a form in several languages, such as `signup.errors.taken`. */
  key: Schema.optionalKey(Schema.String.pipe(Schema.refine(isErrorKey))),
  /** The values the translation puts in its text. */
  params: Schema.optionalKey(Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Finite])))
}))

const Until = Schema.declare((value): value is Effect.Effect<void> => Effect.isEffect(value))

/**
 * The error `save` fails with when the server rejects the values. An error with a field path is shown on that field
 * until the field or an enclosing list or struct changes. For example, adding a row to a list hides the errors in all
 * its rows. An empty path applies to the whole form and appears only in `Errors`.
 *
 * @example
 * ```ts
 * new OmegaForm.Rejected({
 *   errors: [
 *     { path: "", message: "Your account was not created" },
 *     { path: "people.0.email", message: "This address already has an account", key: "signup.errors.taken" }
 *   ]
 * })
 * ```
 *
 * `lockedUntil` locks the form until that effect is done, for example while people have to wait before they try again:
 * the fields, the buttons of the rows and the submit button. What people wrote stays. The lock isn't about what is in
 * the form, so a reset leaves it on. No server can send an effect: add it in the command that saves.
 */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors,
  lockedUntil: Schema.optionalKey(Until)
}) {}
