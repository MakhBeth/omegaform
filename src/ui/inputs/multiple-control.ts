import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Select } from "effect/ui/kit"
import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { OptionProps, sentWith } from "../options.ts"

const Edit = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Chose: { keys: Schema.Array(Schema.String) },
  Blurred: {}
})

const Emitted = UiSchema.TaggedEnum({
  Changed: { value: Schema.Array(OptionProps.fields.value) },
  Cleared: {},
  Left: {}
})

export const MultipleControl = Html.component({
  name: "OmegaFormMultiple",
  props: Schema.Struct({
    selected: Schema.Array(Schema.String),
    options: Schema.Array(OptionProps),
    labelId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ open: false }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
    Chose: ($, { keys }) => {
      // In the order of the options, so that ticking one off and on again leaves the form as it was.
      const value = $.props.options.filter(({ key }) => keys.includes(key)).map(({ value }) => value)
      return $.emit(value.length === 0 ? Emitted.Cleared() : Emitted.Changed({ value }))
    },
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h, { open }) => {
    const { attrs, classes, labelId, options, selected } = h.props
    const locked = isLocked(attrs)
    return Select(h, {
      props: {
        open: open && !locked,
        value: selected,
        multiple: true,
        items: options.map(({ key, label }) => ({ value: key, label })),
        disabled: locked,
        alignItemWithTrigger: false,
        modal: false,
        id: attrs.id ?? h.id("control")
      },
      onEmit: {
        RequestedOpen: () => Edit.Opened(),
        RequestedClose: () => Edit.Closed(),
        Picked: ({ value }) => Edit.Chose({ keys: Array.isArray(value) ? value : [] }),
        Settled: () => undefined
      },
      view: (select) =>
        // The popup is part of the field: moving into it is not leaving.
        h.div.on("focusout", ({ within }) => within ? undefined : Edit.Blurred()).children(
          sentWith(h, attrs, selected),
          // OmegaForm's attributes come last: the part would take out `aria-required`.
          select.trigger(h.button.attrs(marked(classes, "input")))
            .attrs(attrs)
            .disabled(locked)
            .children(select.value(h.span), select.icon(h.span.attrs(marked(classes, "arrow"))).children("▾")),
          select.positioner(h.div.attrs(marked(classes, "positioner"))).children(
            select.popup(h.div.attrs({ "aria-labelledby": labelId, ...marked(classes, "popup") })).children(
              options.map(({ key, label }) =>
                select.item({ element: h.div.attrs(marked(classes, "option")), value: key }).children(
                  select.itemText(h.div).children(label),
                  select.itemIndicator({ element: h.span.attrs(marked(classes, "option-check")), value: key })?.children("✓")
                )
              )
            )
          )
        )
    })
  }
})
