import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { renderer } from "../renderer.ts"

export const checkbox = renderer<boolean>((h, f) =>
  f.wrap(
    f.control(h.input.key("control").attrs({ ...marked(f.classes, "check"), type: "checkbox" }))
      // Unticked is an answer too, and "required" says it has to be ticked.
      .attr("aria-required", undefined)
      // HTML ignores `readonly` on a checkbox.
      .disabled(isLocked(f.attrs))
      .checked(f.value === true)
      .on("change", ({ checked }) => f.change(checked))
      .on("blur", f.blur()),
    { labelBeside: true }
  )
)
