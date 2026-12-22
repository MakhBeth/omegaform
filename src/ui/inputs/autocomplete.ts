import { Predicate, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox } from "effect/ui/kit"
import type { Choice } from "../../core/options.ts"
import { isLocked } from "../field.ts"
import { ChoiceTextsProps, OptionProps } from "../options.ts"
import { type Field, renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Typed: { text: Schema.UndefinedOr(Schema.String) },
  Chose: { keys: Schema.Array(Schema.String) },
  Unmatched: {},
  Blurred: {}
})

const Emitted = UiSchema.TaggedEnum({
  Changed: { value: Schema.NonEmptyArray(OptionProps.fields.value) },
  Cleared: {},
  Left: {}
})

const folded = (text: string) => text.trim().toLowerCase()

const AutocompleteControl = Html.component({
  name: "OmegaFormAutocomplete",
  props: Schema.Struct({
    multiple: Schema.Boolean,
    selected: Schema.Array(Schema.String),
    options: Schema.Array(OptionProps),
    texts: ChoiceTextsProps,
    labelId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  // `text` only while someone edits it: otherwise the input shows the value, whoever changed it.
  model: Schema.Struct({ open: Schema.Boolean, text: Schema.UndefinedOr(Schema.String) }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ open: false, text: undefined }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
    Typed: ($, { text }) => $.evolve({ text }),
    Chose: ($, { keys }) => {
      const [first, ...rest] = keys.flatMap((key) => $.props.options.find((option) => option.key === key) ?? [])
      return $.emit(
        first === undefined
          ? Emitted.Cleared()
          : Emitted.Changed({ value: [first.value, ...rest.map(({ value }) => value)] })
      )
    },
    Unmatched: ($) => $.model,
    Blurred: ($) => {
      const { multiple, options, selected } = $.props
      const text = folded($.model.text ?? "")
      const left = $.evolve({ text: undefined })
      // Someone who typed a whole option and moved on chose it.
      const typed = text === "" ? undefined : options.find(({ label }) => folded(label) === text)
      if (typed === undefined || selected.includes(typed.key)) return left.emit(Emitted.Left())
      const before = multiple ? options.filter(({ key }) => selected.includes(key)).map(({ value }) => value) : []
      const [first = typed.value, ...rest] = [...before, typed.value]
      return left.emit(Emitted.Changed({ value: [first, ...rest] })).emit(Emitted.Left())
    }
  },
  view: (h, { open, text }) => {
    const { attrs, labelId, multiple, options, selected, texts } = h.props
    const locked = isLocked(attrs)
    const labels = new Map(options.map(({ key, label }) => [key, label]))
    const names = new Map(options.map(({ key, remove }) => [key, remove]))
    const [only] = selected
    return Combobox(h, {
      props: {
        open: open && !locked,
        value: multiple ? selected : only ?? null,
        multiple,
        inputValue: text ?? (multiple || only === undefined ? "" : labels.get(only) ?? ""),
        items: options.map(({ key, label }) => ({ value: key, label })),
        autoHighlight: true,
        disabled: attrs.disabled !== undefined,
        readOnly: attrs.readonly !== undefined,
        dismissLabel: texts.close,
        removedLabel: texts.removed
      },
      onEmit: {
        RequestedOpen: () => Edit.Opened(),
        RequestedClose: () => Edit.Closed(),
        Picked: ({ value }) => Edit.Chose({ keys: value === null ? [] : Predicate.isString(value) ? [value] : value }),
        RequestedInputValue: ({ inputValue, reason }) =>
          Edit.Typed({ text: reason === "input-change" ? inputValue : undefined }),
        Highlighted: () => undefined,
        Settled: () => undefined
      },
      view: (combobox) => {
        const unmatched = text !== undefined && text.trim() !== "" && combobox.highlighted === null
        // OmegaForm's attributes come last: the part would take out `aria-required`.
        const input = combobox.input(
          h.input
            .attr("type", "text")
            .on("blur", Edit.Blurred())
            // Submitting would drop the text without a word.
            .on("keydown", ({ composing, key }) => key === "Enter" && !composing && unmatched ? Edit.Unmatched() : undefined, {
              preventDefault: true
            })
        ).attrs(attrs)
        return h.div(
          multiple
            ? combobox.chips(h.div).children(
                combobox.selectedItems.map(({ label, value }) =>
                  combobox.chip({ element: h.div, value }).children(
                    label,
                    combobox.chipRemove({ element: h.button.attr("aria-label", names.get(value)), value }).children("×")
                  )
                ),
                input
              )
            : combobox.inputGroup(h.div).children(
                input,
                combobox.clear({
                  element: h.button.attrs({ "aria-label": texts.clear, "data-omega": "clear" })
                })?.disabled(locked).children("×")
              ),
          combobox.positioner(h.div.attr("data-omega", "positioner")).children(
            combobox.popup(h.div.attr("data-omega", "popup")).children(
              combobox.empty(h.div).children(texts.noMatch),
              combobox.list(h.div.attr("aria-labelledby", labelId)).children(
                combobox.items.map(({ label, value }) =>
                  combobox.item({ element: h.div, value }).children(
                    h.span(label),
                    combobox.itemIndicator({ element: h.span, value })?.children("✓")
                  )
                )
              )
            )
          )
        )
      }
    })
  }
})

const propsOf = (f: Pick<Field<never>, "options" | "texts" | "labelId" | "attrs">, held: ReadonlyArray<unknown>) => ({
  // As they were picked: Backspace takes out the last one.
  selected: held.flatMap((value) => f.options.find((option) => option.value === value)?.key ?? []),
  options: f.options,
  texts: f.texts,
  labelId: f.labelId,
  attrs: f.attrs
})

export const autocompleteInput = renderer<Choice>((h, f) =>
  f.wrap(
    AutocompleteControl(h, {
      props: { multiple: false, ...propsOf(f, [f.value]) },
      onEmit: {
        Changed: ({ value: [value] }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      }
    })
  )
)

export const autocompleteMultipleInput = renderer<ReadonlyArray<Choice>>((h, f) =>
  f.wrap(
    AutocompleteControl(h, {
      props: { multiple: true, ...propsOf(f, Array.isArray(f.value) ? f.value : []) },
      onEmit: {
        Changed: ({ value }) => f.change(value),
        Cleared: () => f.clear(),
        Left: () => f.blur()
      }
    })
  )
)
