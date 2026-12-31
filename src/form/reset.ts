/** Back to where the form started or last saved, or to an empty one. */
import { start } from "../core/form/draft.ts"
import { begin, type Model } from "../core/form/model.ts"
import { ask, type Inside, type Step } from "./form.ts"

/** What is being saved goes on. */
const from = ({ busy }: Model, { draft }: Pick<Model, "draft">) => ({ model: { ...begin(draft), busy } })

export const toStart: Step<unknown> = (model) => from(model, { draft: model.baseline })

const toEmpty: Step<unknown> = (model, _, { ast }) => from(model, { draft: start(ast) })

const button = (step: Step<unknown>) => ({ page }: Pick<Inside, "page">) =>
  page.part("button", (b) => b.attr("type", "button").on("click", ask(step, undefined)))

/** The button that brings back the values the form started from, or last saved. */
export const reset = /* @__PURE__ */ button(toStart)

/** The button that empties the form. */
export const clear = /* @__PURE__ */ button(toEmpty)
