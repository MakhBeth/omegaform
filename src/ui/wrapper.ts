import { type Classes, marked } from "../form/classes.ts"
import type { Wrapper } from "./renderer.ts"

export const wrapperWith = (classes: Classes): Wrapper => (
  h,
  { error, errorId, hint, hintId, id, label, labelBeside, labelId, optional, tip, tipId },
  control
) => {
  const name = h.label
    .attrs({ ...marked(classes, "label"), id: labelId, for: id })
    .children(label, optional === undefined ? null : ` (${optional})`)
  const message = h.p.attrs({ ...marked(classes, "error"), id: errorId })
  return h.div.attrs(marked(classes, "field")).children(
    labelBeside ? null : name,
    hint === undefined ? null : h.p.attrs({ ...marked(classes, "hint"), id: hintId }).children(hint),
    labelBeside ? h.div.key("control").attrs(marked(classes, "checkbox")).children(control, name) : control,
    error === undefined ? message : message.children(error),
    tip === undefined ? null : h.p.attrs({ ...marked(classes, "tip"), id: tipId }).children(tip)
  )
}
