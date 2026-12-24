import { isLocked } from "../field.ts"
import { renderer } from "../renderer.ts"

/** Its label stands beside it, so it draws by itself what the wrapper draws for the others. */
export const checkbox = renderer<boolean>((h, f) =>
  h.div.attr("data-omega", "field").children(
    f.hint === undefined ? null : h.p.attrs({ "data-omega": "hint", id: f.hintId }).children(f.hint),
    h.div.key("control").attr("data-omega", "checkbox").children(
      f.control(h.input.attr("type", "checkbox"))
        // Unticked is an answer too, and "required" says it has to be ticked.
        .attr("aria-required", undefined)
        // HTML ignores `readonly` on a checkbox.
        .disabled(isLocked(f.attrs))
        .checked(f.value === true)
        .on("change", ({ checked }) => f.change(checked))
        .on("blur", f.blur()),
      h.label.attrs({ "data-omega": "label", id: f.labelId, for: f.id }).children(f.label)
    ),
    f.errors[0] === undefined ? null : h.p.attrs({ "data-omega": "error", id: f.errorId }).children(f.errors[0]),
    f.tip === undefined ? null : h.p.attrs({ "data-omega": "tip", id: f.tipId }).children(f.tip)
  )
)
