/** What the server says is wrong. */
import { Schema } from "effect"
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
 */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors
}) {}
