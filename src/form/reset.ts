/** Back to where the form started or last saved, or to an empty one. */
import { start } from "../core/form/draft.ts"
import { again } from "../core/form/starts.ts"
import { ask, type Inside, type Step } from "./form.ts"
import type { FormParts, InView } from "./types.ts"

export const toStart: Step<unknown> = (model) => ({ model: again(model, model.baseline) })

export const toEmpty: Step<unknown> = (model, _, { ast }) => ({ model: again(model, start(ast), { "": "empty" }) })

type Button = <Name extends string, E, T>(form: InView<Name, E, T>) => FormParts<T, E>["reset"]

const button = (step: Step<unknown>): Button =>
  // SAFETY: the view of every form has it.
  (({ page }: Inside) => page.part("button", (b) => b.attr("type", "button").on("click", ask(step, undefined)))) as never

/** The button that brings back the values the form started from, or last saved. */
export const reset = /* @__PURE__ */ button(toStart)

/** The button that empties the form. */
export const clear = /* @__PURE__ */ button(toEmpty)
