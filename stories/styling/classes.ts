import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import "./classes.css"

const form = OmegaForm.init({
  classes: {
    field: "stack",
    label: "caption",
    hint: "note",
    tip: "note",
    error: "problem",
    input: "box pad",
    number: "box row",
    "number-input": "bare pad",
    step: "square",
    choices: "bare",
    choice: "row",
    checkbox: "row",
    popup: "box sheet",
    option: "pad pick",
    submit: "action",
    errors: "problem frame",
    "errors-title": "caption"
  }
})

const Order = Schema.Struct({
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  bottles: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 12 })),
  extras: Schema.Array(Schema.Literals(["glasses", "corkscrew", "gift box"]))
})

const Feedback = Schema.Struct({
  rating: Schema.Literals(["Good", "Bad"]),
  comment: Schema.NonEmptyString,
  contact: Schema.Boolean
})

const OrderForm = form.make("OrderForm", Order)
const FeedbackForm = form.make("FeedbackForm", Feedback)

const Message = UiSchema.TaggedEnum({ ClickedDensity: {} })

export const ClassesPage = Html.component({ name: "ClassesPage", model: Schema.Boolean, message: Message }).make({
  init: () => false,
  update: ($) => !$.model,
  view: (h, compact) =>
    h.div.attrs({ class: "classes-demo", "data-density": compact ? "compact" : undefined }).children(
      h.button
        .attrs({ type: "button", "aria-pressed": compact ? "true" : "false" })
        .on("click", Message.ClickedDensity())
        .children("Compact"),
      OrderForm.Form(h, {
        view: ({ root, submit }) =>
          root(h.form).children(
            OrderForm.Input(h, "email", { hint: "We only write about your order" }),
            OrderForm.Input(h, "bottles"),
            OrderForm.Input(h, "extras", { kind: "multiple" }),
            OrderForm.Errors(h),
            submit(h.button).children("Order")
          )
      }),
      FeedbackForm.Form(h, {
        view: ({ root, submit }) =>
          root(h.form).children(
            FeedbackForm.Input(h, "rating"),
            FeedbackForm.Input(h, "comment", { kind: "textarea", attrs: { class: "box pad tall" } }),
            FeedbackForm.Input(h, "contact", { label: "You can write to me" }),
            FeedbackForm.Errors(h),
            submit(h.button).children("Send")
          )
      })
    )
})
