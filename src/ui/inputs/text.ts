import { Predicate } from "effect"
import { marked } from "../../form/classes.ts"
import { typing } from "../field.ts"
import { type Attrs, type Builtins, type Field, renderer } from "../renderer.ts"

const textOf = ({ value }: Field<string>) => Predicate.isString(value) ? value : ""

/** Only under 20, the width browsers already use: a bigger `size` would leave a narrow page. */
const sizeOf = ({ meta }: Field<string>) =>
  meta?.type === "string" && meta.maxLength !== undefined && meta.maxLength < 20 ? `${meta.maxLength}` : undefined

/** An emptied text says nothing, also where a branch of a union has `""` as a choice. */
const typed = (field: Field<string>) => ({ value }: { readonly value: string }) =>
  value === "" ? field.clear() : field.change(value)

const inputOf = (type: string, attributes: Attrs) =>
  renderer<string>((h, field) =>
    field.wrap(
      field.control(h.input.attrs({ ...marked(field.classes, "input"), type, size: sizeOf(field), ...attributes }))
        .value(textOf(field))
        .on("input", typed(field))
        .on("blur", field.blur())
    )
  )

export const stringInput = inputOf("text", typing)

export const emailInput = inputOf("email", { ...typing, autocomplete: "email" })

export const textareaInput = renderer<string>((h, field) =>
  field.wrap(
    field.control(h.textarea.attrs({ ...marked(field.classes, "input"), ...typing }))
      .value(textOf(field))
      .on("input", typed(field))
      .on("blur", field.blur())
  )
)

export type TextKind = "string" | "email" | "password" | "textarea" | "tel" | "url" | "search" | "color" | "unknown"

export const textInputs: Pick<Builtins, TextKind> = {
  string: stringInput,
  email: emailInput,
  password: inputOf("password", typing),
  textarea: textareaInput,
  tel: inputOf("tel", { ...typing, autocomplete: "tel" }),
  url: inputOf("url", { ...typing, autocomplete: "url" }),
  search: inputOf("search", typing),
  color: inputOf("color", { size: undefined }),
  unknown: stringInput
}
