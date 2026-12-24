import type { Wrapper } from "./renderer.ts"

export const defaultWrapper: Wrapper = (
  h,
  { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId },
  control
) =>
  h.div.attr("data-omega", "field").children(
    h.label.attrs({ "data-omega": "label", id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
    hint === undefined ? null : h.p.attrs({ "data-omega": "hint", id: hintId }).children(hint),
    control,
    error === undefined ? null : h.p.attrs({ "data-omega": "error", id: errorId }).children(error),
    tip === undefined ? null : h.p.attrs({ "data-omega": "tip", id: tipId }).children(tip)
  )
