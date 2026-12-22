import type { Wrapper } from "./renderer.ts"

export const defaultWrapper: Wrapper = (
  h,
  { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId },
  control
) =>
  h.div(
    h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
    hint === undefined ? null : h.p.attr("id", hintId).children(hint),
    control,
    error === undefined ? null : h.p.attr("id", errorId).children(error),
    tip === undefined ? null : h.p.attr("id", tipId).children(tip)
  )
