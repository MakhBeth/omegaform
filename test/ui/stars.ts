import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Chosen = UiSchema.TaggedEnum({ Rated: { value: Schema.Number } })

/** Native radios: the browser gives them one Tab stop, the arrow keys and the disabled state of the fieldset. */
const Stars = Html.component({
  name: "Stars",
  props: Schema.Struct({
    value: Schema.Number,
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

export const rating = OmegaForm.renderer<number>((h, f) =>
  f.wrap(
    Stars(h, {
      props: { value: f.value ?? 0, attrs: f.attrs, labelId: f.labelId },
      onEmit: { Rated: ({ value }) => f.change(value) }
    })
  )
)
