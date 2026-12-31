import { start } from "../core/form/draft.ts"
import { again, type Origin } from "../core/form/starts.ts"
import { ask, type Inside, type Model, type Step } from "./form.ts"
import type { FormParts, InView } from "./types.ts"

/** The lock of a refusal ends with what was refused. */
const fresh = (model: Model, draft: Model["draft"], origin?: { readonly "": Origin }): Model => ({
  ...again(model, draft, origin),
  busy: model.busy === true
})

export const toStart: Step<unknown> = (model) => ({ model: fresh(model, model.baseline) })

export const restart: Step<unknown> = (model, value, form) => ({ ...toStart(model, value, form), run: form.onStart })

export const toEmpty: Step<unknown> = (model, _, { ast, onStart }) => ({
  model: fresh(model, start(ast), { "": "empty" }),
  run: onStart
})

type Button = <Name extends string, E, T>(form: InView<Name, E, T>) => FormParts<T, E>["reset"]

const button = (step: Step<unknown>): Button =>
  // SAFETY: the view of every form has it.
  (({ page }: Inside) => page.part("button", (b) => b.attr("type", "button").on("click", ask(step, undefined)))) as never

/** The button that brings back the values the form started from, or last saved. */
export const reset = /* @__PURE__ */ button(restart)

/** The button that empties the form. */
export const clear = /* @__PURE__ */ button(toEmpty)
