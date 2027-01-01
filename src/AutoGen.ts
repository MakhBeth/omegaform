/**
 * A form drawn from its schema. This loads every input, so a small form names its inputs instead.
 *
 * **Example** (All of a form)
 *
 * ```ts
 * SupplierForm(h, {
 *   view: (form) =>
 *     form.root(h.form).children(
 *       AutoGen.fields(form),
 *       Feedback.errors(form),
 *       form.submit(h.button).children("Save"),
 *       Feedback.status(form)
 *     )
 * })
 * ```
 */
export {
  type AutoGenOptions as Options,
  type Drawing,
  fields,
  type FieldsInput as Fields,
  input,
  type Inputs,
  withInputs
} from "./form/autogen.ts"
export type { AnyInput, BoundAny } from "./form/input-types.ts"
