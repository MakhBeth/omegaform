/** How often a form started again: a control that keeps what was typed drops it then. */
import { begin, type Model } from "./model.ts"
import { type Changed, rekeyed } from "./rows.ts"

export const startsIn = ({ at }: Model): number => Number(at["starts"]?.[""] ?? 0)

/** Where the values it starts from come from. Without it, from the page. */
export type Origin = "empty" | "saved"

/** A form that starts again from `draft`. What is being saved goes on. */
export const again = (
  model: Model,
  draft: unknown,
  origin?: { readonly ""?: Origin },
  changed?: Changed
): Model =>
  rekeyed(model, {
    ...begin(draft),
    busy: model.busy,
    at: { starts: { "": startsIn(model) + 1 }, origin: origin ?? model.at["origin"] ?? {} }
  }, changed)
