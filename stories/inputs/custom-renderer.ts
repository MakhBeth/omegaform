import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import "./stars.css"

const Chosen = UiSchema.TaggedEnum({ Rated: { value: Schema.Finite } })

const body = "m42.09 36.36 20.8-32.87c1.27-2 4.2-1.95 5.39.1l19.49 33.56 35.27 9.18c2.2.57 3.09 3.22 1.68 5l-21.99 27.95 4.03 36.06c.26 2.31-1.99 4.1-4.18 3.33l-38.02-16.1-38.07 16.7c-2.2.97-4.63-.78-4.41-3.17l3.46-38.39L3.4 52.97c-1.53-1.71-.78-4.44 1.42-5.12l37.27-11.49z"
const shadow = "M106.65 114.04c-.57 1.54-2.3 2.5-4.01 1.9L64.57 99.82l-38.13 16.72c-1.78.78-3.7-.21-4.27-1.87l-.15 1.7c-.22 2.4 2.22 4.14 4.42 3.17l38.13-16.72 38.07 16.12c2.2.77 4.44-1.02 4.18-3.33l-.17-1.57z"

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
      .attrs({ class: "stars", role: "radiogroup", tabindex: "-1", "aria-labelledby": h.props.labelId, ...h.props.attrs })
      .children(
        [1, 2, 3, 4, 5].map((n) =>
          h.label.children(
            h.input
              .attrs({ type: "radio", name: h.id("star") })
              .checked(n === h.props.value)
              .on("change", Chosen.Rated({ value: n })),
            // Hidden from screen readers, or the face that CSS draws would end up in the name of the radio.
            h.span.attrs({ class: "star", "aria-hidden": "true" }).children(
              h.svg.attr("viewBox", "0 0 127.08 121.81").children(
                h.path.attr("d", body),
                h.circle.attrs({ cx: "34.57", cy: "84.16", r: "4.82" }),
                h.circle.attrs({ cx: "93.2", cy: "84.16", r: "4.82" }),
                h.path.attr("d", shadow)
              )
            ),
            h.span.attr("class", "visually-hidden").children(n === 1 ? "1 star" : `${n} stars`)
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
