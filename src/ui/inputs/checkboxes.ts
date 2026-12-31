import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Choice } from "../../core/options.ts"
import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { OptionProps } from "../options.ts"
import { renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({ Ticked: { key: Schema.String, checked: Schema.Boolean }, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({
  Changed: { value: Schema.Array(OptionProps.fields.value) },
  Cleared: {},
  Left: {}
})

const Group = Html.ref("OmegaForm.checkboxes", "fieldset")

// A value out of the options goes away with its box, and the focus with it.
const KeepFocus = Command.make("OmegaForm.keepFocus", {}, () =>
  Renderer.Refs.use((refs) => refs.lookup(Group)).pipe(
    Effect.map(Option.map((group) => {
      // No DOM in a test host.
      if ("focus" in group && group.ownerDocument.activeElement === group.ownerDocument.body) group.focus()
    })),
    Effect.as(Component.noop)
  ))

const CheckboxesControl = Html.component({
  name: "OmegaFormCheckboxes",
  props: Schema.Struct({
    selected: Schema.Array(Schema.String),
    options: Schema.Array(OptionProps),
    labelId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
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
      return $.emit(value.length === 0 ? Emitted.Cleared() : Emitted.Changed({ value })).run(KeepFocus.make())
    },
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h) => {
    const { attrs, classes, labelId, options, selected } = h.props
    return h.fieldset
      .ref(Group)
      .attrs({ tabindex: "-1", "aria-labelledby": labelId, ...marked(classes, "choices") })
      .attrs(attrs)
      // ARIA has no required groups.
      .attr("aria-required", undefined)
      .disabled(isLocked(attrs))
      .on("focusout", ({ within }) => within ? undefined : Edit.Blurred())
      .children(
        // So that the browser says something also when no box is ticked.
        h.input.key("").attrs({ type: "hidden", name: attrs.name, value: "" }),
        options.map(({ key, label }) =>
          h.label.key(key).attrs(marked(classes, "choice")).children(
            h.input
              .attrs({ ...marked(classes, "check"), type: "checkbox", name: attrs.name, value: key })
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
})
