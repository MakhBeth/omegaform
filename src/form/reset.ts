/** Back to where the form started or last saved, or to an empty one. */
import { start } from "../core/form/draft.ts"
import { again } from "../core/form/starts.ts"
import { ask, type Inside, type Step } from "./form.ts"

export const toStart: Step<unknown> = (model) => ({ model: again(model, model.baseline) })

export const toEmpty: Step<unknown> = (model, _, { ast }) => ({ model: again(model, start(ast), { "": "empty" }) })

const button = (step: Step<unknown>) => ({ page }: Pick<Inside, "page">) =>
  page.part("button", (b) => b.attr("type", "button").on("click", ask(step, undefined)))

/** The button that brings back the values the form started from, or last saved. */
export const reset = /* @__PURE__ */ button(toStart)

/** The button that empties the form. */
export const clear = /* @__PURE__ */ button(toEmpty)
