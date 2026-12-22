import { Predicate } from "effect"
import { renderer } from "../renderer.ts"

const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

export const stringInput = renderer<string>((h, field) =>
  field.wrap(
    // Without a key, a hint that takes the place of the error draws a new input, and the focus is lost.
    field.control(h.input.key("control").attrs({ type: "text", ...typing }))
      .value(Predicate.isString(field.value) ? field.value : "")
      .on("input", ({ value }) => field.change(value))
      .on("blur", field.blur())
  )
)
