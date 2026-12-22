import type { Wrapper } from "./renderer.ts"

export const defaultWrapper: Wrapper = (
  h,
  { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId },
  control
) =>
  h.div(
    h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
    hint === undefined ? null : h.p.attr("id", hintId).children(hint),
    // Without a keyed parent, a hint that takes the place of the error draws the control again, without the focus.
    h.div.key("control").children(control),
    error === undefined ? null : h.p.attr("id", errorId).children(error),
    tip === undefined ? null : h.p.attr("id", tipId).children(tip)
  )
