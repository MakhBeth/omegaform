import { Predicate } from "effect"
import { renderer } from "../renderer.ts"

const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

export const stringInput = renderer<string>((h, field) =>
  field.wrap(
    field.control(h.input.attrs({ type: "text", ...typing }))
      .value(Predicate.isString(field.value) ? field.value : "")
      .on("input", ({ value }) => field.change(value))
      .on("blur", field.blur())
  )
)
