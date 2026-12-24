import { type Classes, marked } from "./classes.ts"
import type { Wrapper } from "./renderer.ts"

export const wrapperWith = (classes: Classes): Wrapper => (
  h,
  { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId },
  control
) =>
  h.div.attrs(marked(classes, "field")).children(
    h.label.attrs({ ...marked(classes, "label"), id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
    hint === undefined ? null : h.p.attrs({ ...marked(classes, "hint"), id: hintId }).children(hint),
    control,
    error === undefined ? null : h.p.attrs({ ...marked(classes, "error"), id: errorId }).children(error),
    tip === undefined ? null : h.p.attrs({ ...marked(classes, "tip"), id: tipId }).children(tip)
  )
