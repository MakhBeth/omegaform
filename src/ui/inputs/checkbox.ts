import { marked } from "../classes.ts"
import { isLocked } from "../field.ts"
import { renderer } from "../renderer.ts"

export const checkbox = renderer<boolean>((h, f) =>
  f.wrap(
    h.span.key("control").children(
      // The browser sends nothing for an unticked box. When it is ticked, its own value comes after this one.
      h.input.attrs({ type: "hidden", name: f.attrs.name, value: "false" }).disabled(isLocked(f.attrs)),
      f.control(h.input.key("control").attrs({ ...marked(f.classes, "check"), type: "checkbox", value: "true" }))
        // Unticked is an answer too, and "required" says it has to be ticked.
        .attr("aria-required", undefined)
        // HTML ignores `readonly` on a checkbox.
        .disabled(isLocked(f.attrs))
        .checked(f.value === true)
        .on("change", ({ checked }) => f.change(checked))
        .on("blur", f.blur())
    ),
    { labelBeside: true }
  )
)
