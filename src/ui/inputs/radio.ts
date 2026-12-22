import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { isLocked } from "../field.ts"
import { OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Chose: { value: OptionProps.fields.value }, Emptied: {}, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({ Changed: { value: OptionProps.fields.value }, Cleared: {}, Left: {} })

const Group = Html.ref("OmegaForm.radio", "fieldset")

const FocusGroup = Command.make("OmegaForm.focusRadio", {}, () =>
  Renderer.Refs.use((refs) => refs.lookup(Group)).pipe(
    Effect.map(Option.map((group) => {
      // No DOM in a test host.
      if ("focus" in group) group.focus()
    })),
    Effect.as(Component.noop)
  ))

/** Native radios: the browser gives them one Tab stop, the arrow keys and the disabled state of the fieldset. */
const RadioControl = Html.component({
  name: "OmegaFormRadio",
  props: Schema.Struct({
    selected: Schema.UndefinedOr(Schema.String),
    options: Schema.Array(OptionProps),
    labelId: Schema.String,
    /** The name of ×, on a field that can go without an answer. */
    clear: Schema.UndefinedOr(Schema.String),
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: Schema.Null,
  message: Edit,
  events: Emitted
}).make({
  init: () => null,
  update: {
    Chose: ($, { value }) => $.emit(Emitted.Changed({ value })),
    // × goes away with the value, and the focus with it.
    Emptied: ($) => $.emit(Emitted.Cleared()).run(FocusGroup.make()),
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, clear, labelId, options, selected } = h.props
    const locked = isLocked(attrs)
    return h.div.on("focusout", ({ within }) => within ? undefined : Edit.Blurred()).children(
      h.fieldset
        .ref(Group)
        .attrs({ role: "radiogroup", tabindex: "-1", "aria-labelledby": labelId, "data-omega": "choices" })
        .attrs(attrs)
        .disabled(locked)
        .children(
          options.map(({ key, label, value }) =>
            h.label.key(key).children(
              h.input
                // The id keeps apart two forms with the same field.
                .attrs({ type: "radio", name: `${attrs.id}-choice`, value: key })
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
            .attrs({ type: "button", "aria-label": clear, "aria-controls": attrs.id, "data-omega": "clear" })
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
        clear: f.required ? undefined : f.texts.clear,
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
