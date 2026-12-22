import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 }))

const Steps = Schema.Struct({ near: Quantity, spaced: Quantity, compact: Quantity, none: Quantity })

const StepsForm = OmegaForm.init().make("StepsForm", Steps)

export const StepsPage = Html.component({ name: "StepsPage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    StepsForm.Form(h, {
      props: { initial: { near: 2, spaced: 2, compact: 2, none: 2 } },
      view: ({ root }) =>
        root(h.form).children(
          // The property is inherited: set it on `:root` for the whole app, on a form, or around one field.
          h.section.attr("style", "--omega-step: near").children(StepsForm.Input(h, "near")),
          h.section.attr("style", "--omega-step: spaced").children(StepsForm.Input(h, "spaced")),
          h.section.attr("style", "--omega-step: compact").children(StepsForm.Input(h, "compact")),
          h.section.attr("style", "--omega-step: none").children(
            StepsForm.Input(h, "none", { hint: "The arrow keys still work" })
          )
        )
    })
})
