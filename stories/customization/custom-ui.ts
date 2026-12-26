import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./rating.ts"

const form = OmegaForm.extend({ inputs: { rating } })

const Review = Schema.Struct({
  name: Schema.NonEmptyString,
  score: Schema.Finite
})

const ReviewForm = form.make("ReviewForm", Review)

const Message = UiSchema.TaggedEnum({ Sent: { score: Schema.Finite } })

export const ReviewPage = Html.component({ name: "ReviewPage", model: Schema.Finite, message: Message }).make({
  init: () => 0,
  update: (_, { score }) => score,
  view: (h, sent) =>
    ReviewForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ score: value.score }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          ReviewForm.Input(h, "name"),
          ReviewForm.Input(h, "score", { kind: "rating", hint: "5 stars is the best" }),
          ReviewForm.Errors(h),
          submit(h.button).children("Send"),
          sent === 0 ? null : h.p(`Sent: ${sent}`)
        )
    })
})
