import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Chosen = UiSchema.TaggedEnum({ Rated: { value: Schema.Finite } })

/** Native radios: the browser gives them one Tab stop, the arrow keys and the disabled state of the fieldset. */
const Stars = Html.component({
  name: "Stars",
  props: Schema.Struct({
    value: Schema.Finite,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    labelId: Schema.String
  }),
  model: Schema.Null,
  message: Chosen,
  events: Chosen
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    h.fieldset
      .attrs({ role: "radiogroup", tabindex: "-1", "aria-labelledby": h.props.labelId, ...h.props.attrs })
      .children(
        [1, 2, 3, 4, 5].map((n) =>
          h.label.children(
            h.input
              .attrs({ type: "radio", name: h.id("star") })
              .checked(n === h.props.value)
              .on("change", Chosen.Rated({ value: n })),
            n === 1 ? "1 star" : `${n} stars`
          )
        )
      )
})

const rating = OmegaForm.renderer<number>((h, f) =>
  f.wrap(
    Stars(h, {
      props: { value: f.value ?? 0, attrs: f.attrs, labelId: f.labelId },
      onEmit: { Rated: ({ value }) => f.change(value) }
    })
  )
)

const { make } = OmegaForm.init({
  inputs: { rating },
  wrapper: (h, { error, errorId, hint, hintId, id, label, labelId, optional }, control) =>
    h.section(
      h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
      hint === undefined ? null : h.p.attr("id", hintId).children(hint),
      // Without the key, the control loses the focus when the hint or the error comes and goes.
      h.div.key("control").children(control),
      error === undefined ? null : h.p.attrs({ id: errorId, class: "error" }).children(error)
    )
})

const Review = Schema.Struct({
  name: Schema.NonEmptyString,
  score: Schema.Finite
})

const ReviewForm = make("ReviewForm", Review)

const Message = UiSchema.TaggedEnum({ Sent: { score: Schema.Finite } })

export const ReviewPage = Html.component({ name: "ReviewPage", model: Schema.Finite, message: Message }).make({
  init: () => 0,
  update: (_, { score }) => score,
  view: (h, sent) =>
    ReviewForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ score: value.score }) },
      view: (form) =>
        form.root(h.form).children(
          ReviewForm.Input(h, "name"),
          ReviewForm.Input(h, "score", { kind: "rating", hint: "5 stars is the best" }),
          ReviewForm.Errors(h),
          form.submit(h.button).children("Send"),
          sent === 0 ? null : h.p(`Sent: ${sent}`)
        )
    })
})
