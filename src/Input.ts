/**
 * The inputs of a form. A page loads only the ones it names.
 *
 * Every input can be called in three ways, so that nobody has to repeat the form:
 *
 * **Example** (One input, three ways)
 *
 * ```ts
 * Input.text(form, "name", { hint: "As on your passport" })
 *
 * // For one form: the one in the view, or `SupplierForm` itself, next to it at the top of the module.
 * const text = Input.text(SupplierForm, { validateOnBlur: true })
 * text("name")
 *
 * // For every form with a text at `email`.
 * const email = Input.text("email", { label: "E-mail" })
 * email(form)
 * ```
 */
export type {
  Bound,
  BoundChoice,
  ChoiceInput,
  Defaults,
  Drawn,
  Input,
  ManyInput,
  NumberInput,
  Options,
  TextareaInput,
  TextInput
} from "./form/input-types.ts"
export type { ControlAttributes, NumberOptions, TextareaAttributes } from "./ui/renderer.ts"

export { autocomplete, autocompleteMultiple } from "./form/autocomplete.ts"
export { branch } from "./form/branch.ts"
export { checkbox } from "./form/checkbox.ts"
export { checkboxes } from "./form/checkboxes.ts"
export { date } from "./form/date.ts"
export { email } from "./form/email.ts"
export { password, text, withDefaults } from "./form/input.ts"
export { multiple } from "./form/multiple.ts"
export { number } from "./form/number.ts"
export { radio } from "./form/radio.ts"
export { range } from "./form/range.ts"
export { make } from "./form/renderer.ts"
export { select } from "./form/select.ts"
export { color, search, tel, textarea, url } from "./form/texts.ts"
export { time } from "./form/time.ts"
