import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { clearName, OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Chose: { key: Schema.String }, Emptied: {}, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({ Changed: { value: OptionProps.fields.value }, Cleared: {}, Left: {} })

const Control = Html.ref("OmegaForm.select", "select")

const SelectControl = Html.component({
  name: "OmegaFormSelect",
  props: Schema.Struct({
    selected: Schema.UndefinedOr(Schema.String),
    options: Schema.Array(OptionProps),
    clear: Schema.UndefinedOr(Schema.String),
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: Schema.Null,
  message: Edit,
  events: Emitted
}).make({
  init: () => null,
  update: {
    Chose: ($, { key }) => {
      const option = $.props.options.find((option) => option.key === key)
      return $.emit(option === undefined ? Emitted.Cleared() : Emitted.Changed({ value: option.value }))
    },
    // × goes away with the value, and the focus with it.
    Emptied: ($) => $.emit(Emitted.Cleared()).run(HtmlCommand.focus(Control, () => Component.noop)),
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, classes, clear, options, selected } = h.props
    const locked = isLocked(attrs)
    return h.div.attrs(marked(classes, "clearable")).children(
      h.select
        .ref(Control)
        .attrs(marked(classes, "input"))
        .attrs(attrs)
        // HTML ignores `readonly` on a select.
        .disabled(locked)
        .children(
          h.option.key("").attr("value", "").selected(selected === undefined),
          options.map(({ key, label }) =>
            h.option.key(`=${key}`).attr("value", key).selected(key === selected).children(label)
          )
        )
        .on("change", ({ value }) => Edit.Chose({ key: value }))
        .on("blur", Edit.Blurred()),
      selected === undefined || clear === undefined
        ? null
        // Out of the Tab order: from the keyboard the blank option does the same.
        : h.button
            .attrs({ type: "button", tabindex: "-1", "aria-label": clear, "aria-controls": attrs.id, ...marked(classes, "clear") })
            .disabled(locked)
            .on("click", Edit.Emptied())
            .children("×")
    )
  }
})

export const selectInput = renderer<Choice>((h, f) =>
  f.wrap(
    SelectControl(h, {
      props: {
        selected: f.options.find(({ value }) => value === f.value)?.key,
        options: f.options,
        clear: clearName(f),
        attrs: f.attrs,
        classes: f.classes
      },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      }
    })
  )
)
