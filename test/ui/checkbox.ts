import { Schema } from "effect"
import { OmegaForm } from "../../src/index.ts"

export const Accepted = Schema.Boolean.check(Schema.makeFilter((accepted) => accepted || "Accept the terms"))

/** Draws its own label, hint and error, without the wrapper or a tip. */
export const checkbox = OmegaForm.renderer<boolean>((h, f) =>
  h.div(
    f.control(h.input.attr("type", "checkbox"))
      .checked(f.value ?? false)
      .on("change", ({ checked }) => f.change(checked)),
    h.label.attr("for", f.id).children(f.label),
    f.hint === undefined ? null : h.p.attr("id", f.hintId).children(f.hint),
    f.errors[0] === undefined ? null : h.p.attr("id", f.errorId).children(f.errors[0])
  )
)
