import { Predicate } from "effect"
import { type Attrs, type Builtins, type Field, renderer } from "../renderer.ts"

export const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

const textOf = ({ value }: Field<string>) => Predicate.isString(value) ? value : ""

const inputOf = (type: string, attributes: Attrs) =>
  renderer<string>((h, field) =>
    field.wrap(
      field.control(h.input.attrs({ "data-omega": "input", type, ...attributes }))
        .value(textOf(field))
        .on("input", ({ value }) => field.change(value))
        .on("blur", field.blur())
    )
  )

const stringInput = inputOf("text", typing)

const textarea = renderer<string>((h, field) =>
  field.wrap(
    field.control(h.textarea.attrs({ "data-omega": "input", ...typing }))
      .value(textOf(field))
      .on("input", ({ value }) => field.change(value))
      .on("blur", field.blur())
  )
)

export type TextKind = "string" | "email" | "password" | "textarea" | "tel" | "url" | "search" | "color" | "unknown"

export const textInputs: Pick<Builtins, TextKind> = {
  string: stringInput,
  email: inputOf("email", { ...typing, autocomplete: "email" }),
  password: inputOf("password", typing),
  textarea,
  tel: inputOf("tel", { ...typing, autocomplete: "tel" }),
  url: inputOf("url", { ...typing, autocomplete: "url" }),
  search: inputOf("search", typing),
  color: inputOf("color", {}),
  unknown: stringInput
}
