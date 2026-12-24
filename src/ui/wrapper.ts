import type { Wrapper } from "./renderer.ts"

export const defaultWrapper: Wrapper = (
  h,
  { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId },
  control
) =>
  h.div.attr("data-omega-form", "field").children(
    h.label.attrs({ "data-omega-form": "label", id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
    hint === undefined ? null : h.p.attrs({ "data-omega-form": "hint", id: hintId }).children(hint),
    control,
    error === undefined ? null : h.p.attrs({ "data-omega-form": "error", id: errorId }).children(error),
    tip === undefined ? null : h.p.attrs({ "data-omega-form": "tip", id: tipId }).children(tip)
  )
