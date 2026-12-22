import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { isLocked } from "../field.ts"
import { OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Ticked: { key: Schema.String, checked: Schema.Boolean }, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({
  Changed: { value: Schema.Array(OptionProps.fields.value) },
  Cleared: {},
  Left: {}
})

const CheckboxesControl = Html.component({
  name: "OmegaFormCheckboxes",
  props: Schema.Struct({
    selected: Schema.Array(Schema.String),
    options: Schema.Array(OptionProps),
    labelId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: Schema.Null,
  message: Edit,
  events: Emitted
}).make({
  init: () => null,
  update: {
    Ticked: ($, { checked, key }) => {
      const { options, selected } = $.props
      // In the order of the options, so that ticking one off and on again leaves the form as it was.
      const value = options
        .filter((option) => option.key === key ? checked : selected.includes(option.key))
        .map(({ value }) => value)
      return $.emit(value.length === 0 ? Emitted.Cleared() : Emitted.Changed({ value }))
    },
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, labelId, options, selected } = h.props
    return h.fieldset
      .attrs({ tabindex: "-1", "aria-labelledby": labelId, "data-omega": "choices" })
      .attrs(attrs)
      // ARIA has no required groups.
      .attr("aria-required", undefined)
      .disabled(isLocked(attrs))
      .on("focusout", ({ within }) => within ? undefined : Edit.Blurred())
      .children(
        options.map(({ key, label }) =>
          h.label.key(key).children(
            h.input
              .attrs({ type: "checkbox", value: key })
              .checked(selected.includes(key))
              .on("change", ({ checked }) => Edit.Ticked({ key, checked })),
            label
          )
        )
      )
  }
})

export const checkboxesInput = renderer<ReadonlyArray<Choice>>((h, f) => {
  const held: ReadonlyArray<unknown> = Array.isArray(f.value) ? f.value : []
  return f.wrap(
    CheckboxesControl(h, {
      props: {
        selected: f.options.filter(({ value }) => held.includes(value)).map(({ key }) => key),
        options: f.options,
        labelId: f.labelId,
        attrs: f.attrs
      },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      }
    })
  )
})
