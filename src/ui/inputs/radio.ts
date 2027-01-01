import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { clearName, OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Chose: { value: OptionProps.fields.value }, Emptied: {}, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({ Changed: { value: OptionProps.fields.value }, Cleared: {}, Left: {} })

const Group = Html.ref("OmegaForm.radio", "fieldset")

/** Native radios: the browser gives them one Tab stop, the arrow keys and the disabled state of the fieldset. */
const RadioControl = Html.component({
  name: "OmegaFormRadio",
  props: Schema.Struct({
    selected: Schema.UndefinedOr(Schema.String),
    options: Schema.Array(OptionProps),
    labelId: Schema.String,
    /** The name of ×, on a field that can go without an answer. */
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
    Chose: ($, { value }) => $.emit(Emitted.Changed({ value })),
    // × goes away with the value, and the focus with it.
    Emptied: ($) => $.emit(Emitted.Cleared()).run(HtmlCommand.focus(Group, () => Component.noop)),
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, classes, clear, labelId, options, selected } = h.props
    const locked = isLocked(attrs)
    return h.div.attrs(marked(classes, "clearable")).on("focusout", ({ within }) => within ? undefined : Edit.Blurred()).children(
      h.fieldset
        .ref(Group)
        .attrs({ role: "radiogroup", tabindex: "-1", "aria-labelledby": labelId, ...marked(classes, "choices") })
        .attrs(attrs)
        .disabled(locked)
        .children(
          // So that the browser says something also when no radio is chosen.
          h.input.key("").attrs({ type: "hidden", name: attrs.name, value: "" }),
          options.map(({ key, label, value }) =>
            h.label.key(key).attrs(marked(classes, "choice")).children(
              h.input
                .attrs({ ...marked(classes, "check"), type: "radio", name: attrs.name, value: key })
                .checked(key === selected)
                .on("change", Edit.Chose({ value })),
              label
            )
          )
        ),
      selected === undefined || clear === undefined
        ? null
        // In the Tab order, unlike the × of a select: no key takes back the choice of a radio.
        : h.button
            .attrs({ type: "button", "aria-label": clear, "aria-controls": attrs.id, ...marked(classes, "clear") })
            .disabled(locked)
            .on("click", Edit.Emptied())
            .children("×")
    )
  }
})

export const radioInput = renderer<Choice>((h, f) =>
  f.wrap(
    RadioControl(h, {
      props: {
        selected: f.options.find(({ value }) => value === f.value)?.key,
        options: f.options,
        labelId: f.labelId,
        clear: f.required ? undefined : clearName(f),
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
