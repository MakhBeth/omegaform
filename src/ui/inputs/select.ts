import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { isLocked } from "../field.ts"
import { OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Chose: { key: Schema.String }, Emptied: {}, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({ Changed: { value: OptionProps.fields.value }, Cleared: {}, Left: {} })

const Control = Html.ref("OmegaForm.select", "select")

const FocusSelect = Command.make("OmegaForm.focusSelect", {}, () =>
  Renderer.Refs.use((refs) => refs.lookup(Control)).pipe(
    Effect.map(Option.map((select) => {
      // No DOM in a test host.
      if ("focus" in select) select.focus()
    })),
    Effect.as(Component.noop)
  ))

const SelectControl = Html.component({
  name: "OmegaFormSelect",
  props: Schema.Struct({
    selected: Schema.UndefinedOr(Schema.String),
    options: Schema.Array(OptionProps),
    clear: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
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
    Emptied: ($) => $.emit(Emitted.Cleared()).run(FocusSelect.make()),
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, clear, options, selected } = h.props
    const locked = isLocked(attrs)
    return h.div(
      h.select
        .ref(Control)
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
      selected === undefined
        ? null
        // Out of the Tab order: from the keyboard the blank option does the same.
        : h.button
            .attrs({ type: "button", tabindex: "-1", "aria-label": clear, "aria-controls": attrs.id, "data-omega": "clear" })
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
        clear: f.texts.clear,
        attrs: f.attrs
      },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      }
    })
  )
)
