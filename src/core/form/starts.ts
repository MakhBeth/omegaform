/** How often a form started again: a control that keeps what was typed drops it then. */
import { begin, type Model } from "./model.ts"

export const startsIn = ({ at }: Model): number => Number(at["starts"]?.[""] ?? 0)

/** A form that starts again from `draft`. What is being saved goes on. */
export const again = (model: Model, draft: unknown): Model => ({
  ...begin(draft),
  busy: model.busy,
  at: { starts: { "": startsIn(model) + 1 } }
})
