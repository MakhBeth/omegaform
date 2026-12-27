import { Predicate } from "effect"
import { marked } from "../classes.ts"
import { type Attrs, type Builtins, type Field, renderer } from "../renderer.ts"

export const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

const textOf = ({ value }: Field<string>) => Predicate.isString(value) ? value : ""

/** Only under 20, the width browsers already use: a bigger `size` would leave a narrow page. */
const sizeOf = ({ meta }: Field<string>) =>
  meta?.type === "string" && meta.maxLength !== undefined && meta.maxLength < 20 ? `${meta.maxLength}` : undefined

const inputOf = (type: string, attributes: Attrs) =>
  renderer<string>((h, field) =>
    field.wrap(
      field.control(h.input.attrs({ ...marked(field.classes, "input"), type, size: sizeOf(field), ...attributes }))
        .value(textOf(field))
        .on("input", ({ value }) => field.change(value))
        .on("blur", field.blur())
    )
  )

const stringInput = inputOf("text", typing)

const textarea = renderer<string>((h, field) =>
  field.wrap(
    field.control(h.textarea.attrs({ ...marked(field.classes, "input"), ...typing }))
      .value(textOf(field))
      .on("input", ({ value }) => field.change(value))
      .on("blur", field.blur())
  )
)

export type TextKind = "string" | "email" | "password" | "textarea" | "tel" | "url" | "search" | "color" | "unknown"

export type TextInputs = Pick<Builtins, TextKind>

export const textInputs: TextInputs = {
  string: stringInput,
  email: inputOf("email", { ...typing, autocomplete: "email" }),
  password: inputOf("password", typing),
  textarea,
  tel: inputOf("tel", { ...typing, autocomplete: "tel" }),
  url: inputOf("url", { ...typing, autocomplete: "url" }),
  search: inputOf("search", typing),
  color: inputOf("color", { size: undefined }),
  unknown: stringInput
}
