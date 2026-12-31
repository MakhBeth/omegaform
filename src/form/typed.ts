/** What people typed stays on screen while it says the value: `1,50` isn't rewritten as `1.5`. */
import { change, type Step } from "./form.ts"

/** Changes a value, and keeps how it was typed under the name `typed` of the state. */
export const type: Step<{ readonly path: string; readonly value: unknown; readonly typed: unknown }> = (
  model,
  edit,
  form
) => {
  const { model: next } = change(model, edit, form)
  return { model: { ...next, at: { ...next.at, typed: { ...next.at["typed"], [edit.path]: edit.typed } } } }
}
