/** What people typed stays on screen while it says the value: `1,50` isn't rewritten as `1.5`. */
import { change, type Step } from "./form.ts"
import type { Field } from "./input.ts"

/** What the inputs keep that show something else than the value: the text, that people left it, and what was said. */
export const keeps = ["typed", "left", "said"]

/** What of it there is about a field. */
export const keptOf = ({ kept }: Field) => {
  const [typed, left, said] = kept ?? []
  return { typed, isLeft: left === true, said }
}

/** Changes a value, and keeps how it was typed under the name `typed` of the state. */
export const type: Step<{ readonly path: string; readonly value: unknown; readonly typed: unknown }> = (
  model,
  edit,
  form
) => {
  const { model: next } = change(model, edit, form)
  return { model: { ...next, at: { ...next.at, typed: { ...next.at["typed"], [edit.path]: edit.typed } } } }
}
