import { Predicate } from "effect"
import type { Node } from "../../core/meta.ts"
import { type Attrs, type Builtins, type Field, renderer } from "../renderer.ts"

const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

const textOf = ({ value }: Field<string>) => Predicate.isString(value) ? value : ""

const inputOf = (type: string, attributes: Attrs) =>
  renderer<string>((h, field) =>
    field.wrap(
      field.control(h.input.attrs({ type, ...attributes }))
        .value(textOf(field))
        .on("input", ({ value }) => field.change(value))
        .on("blur", field.blur())
    )
  )

const stringInput = inputOf("text", typing)

const textarea = renderer<string>((h, field) =>
  field.wrap(
    field.control(h.textarea.attrs(typing))
      .value(textOf(field))
      .on("input", ({ value }) => field.change(value))
      .on("blur", field.blur())
  )
)

export const textInputs: Builtins = {
  string: stringInput,
  email: inputOf("email", { ...typing, autocomplete: "email" }),
  password: inputOf("password", typing),
  text: textarea,
  tel: inputOf("tel", { ...typing, autocomplete: "tel" }),
  url: inputOf("url", { ...typing, autocomplete: "url" }),
  search: inputOf("search", typing),
  color: inputOf("color", {}),
  unknown: stringInput
}

export const detect = (node: Node | undefined): string => {
  if (node?.type === "string") return node.format === "email" ? "email" : "string"
  return node?.type === "date" && node.encoded === "string" ? "string" : "unknown"
}
