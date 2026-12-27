import { Predicate, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox } from "effect/ui/kit"
import type { Choice, FieldOption } from "../../core/options.ts"
import { marked } from "../classes.ts"
import { isLocked } from "../field.ts"
import { ChoiceTextsProps, OptionProps, sentWith } from "../options.ts"
import { type Attrs, type Field, renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({
  Opened: {},
  Closed: { left: Schema.Boolean },
  Entered: {},
  Typed: { text: Schema.String },
  Dropped: { closing: Schema.Boolean },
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

type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>]

/** The value with the option typed in full: whoever typed it and moved on chose it. */
const typedIn = (
  { attrs, multiple, options, selected }: {
    readonly attrs: Attrs
    readonly multiple: boolean
    readonly options: ReadonlyArray<FieldOption>
    readonly selected: ReadonlyArray<string>
  },
  typed: string | undefined
): NonEmpty<Choice> | undefined => {
  const text = folded(typed ?? "")
  const option = text === "" || isLocked(attrs) ? undefined : options.find(({ label }) => folded(label) === text)
  if (option === undefined || selected.includes(option.key)) return undefined
  const before = multiple ? selected.flatMap((key) => options.find((option) => option.key === key)?.value ?? []) : []
  const [first = option.value, ...rest] = [...before, option.value]
  return [first, ...rest]
}

const AutocompleteControl = Html.component({
  name: "OmegaFormAutocomplete",
  props: Schema.Struct({
    multiple: Schema.Boolean,
    selected: Schema.Array(Schema.String),
    options: Schema.Array(OptionProps),
    texts: ChoiceTextsProps,
    labelId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  // `text` only while someone edits it: otherwise the input shows the value, whoever changed it.
  // The kit drops the text of a multiple one before it says that it closed: `dropped` keeps it until then.
  model: Schema.Struct({
    open: Schema.Boolean,
    text: Schema.UndefinedOr(Schema.String),
    dropped: Schema.UndefinedOr(Schema.String)
  }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ open: false, text: undefined, dropped: undefined }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($, { left }) => {
      const value = left ? typedIn($.props, $.model.text ?? $.model.dropped) : undefined
      if (value === undefined) return $.evolve({ open: false, dropped: undefined })
      return $.evolve({ open: false, text: undefined, dropped: undefined }).emit(Emitted.Changed({ value }))
    },
    // Enter with nothing highlighted: closing would put the value in place of the text.
    Entered: ($) => {
      const text = $.model.text ?? $.model.dropped
      return $.evolve({ open: text !== undefined && text.trim() !== "", text, dropped: undefined })
    },
    Typed: ($, { text }) => $.evolve({ text, dropped: undefined }),
    Dropped: ($, { closing }) => $.evolve({ text: undefined, dropped: closing ? $.model.text : undefined }),
    Chose: ($, { keys }) => {
      const [first, ...rest] = keys.flatMap((key) => $.props.options.find((option) => option.key === key) ?? [])
      if (first === undefined) return $.emit(Emitted.Cleared())
      const chosen = Emitted.Changed({ value: [first.value, ...rest.map(({ value }) => value)] })
      // The kit leaves a text alone when it is already the label.
      return $.props.multiple ? $.emit(chosen) : $.evolve({ text: undefined }).emit(chosen)
    },
    Unmatched: ($) => $.model,
    Blurred: ($) => {
      const value = typedIn($.props, $.model.text)
      const left = $.evolve({ text: undefined, dropped: undefined })
      return (value === undefined ? left : left.emit(Emitted.Changed({ value }))).emit(Emitted.Left())
    }
  },
  view: (h, { open, text }) => {
    const { attrs, classes, labelId, multiple, options, selected, texts } = h.props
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
        RequestedClose: ({ reason }) =>
          reason === "none" ? Edit.Entered() : Edit.Closed({ left: reason === "focus-out" || reason === "outside-press" }),
        // One Escape too many would take out every chip.
        Picked: ({ reason, value }) =>
          multiple && reason === "escape-key"
            ? undefined
            : Edit.Chose({ keys: value === null ? [] : Predicate.isString(value) ? [value] : value }),
        RequestedInputValue: ({ inputValue, reason }) =>
          reason === "input-change"
            ? Edit.Typed({ text: inputValue })
            : Edit.Dropped({ closing: multiple && reason === "input-clear" }),
        Highlighted: () => undefined,
        Settled: () => undefined
      },
      view: (combobox) => {
        const unmatched = text !== undefined && text.trim() !== "" && combobox.highlighted === null
        // OmegaForm's attributes come last: the part would take out `aria-required`.
        const input = combobox.input(
          h.input
            .attrs({ ...marked(classes, "input", multiple ? "chips-input" : "input"), type: "text" })
            .on("blur", Edit.Blurred())
            // Submitting would drop the text without a word.
            .on("keydown", ({ composing, key }) => key === "Enter" && !composing && unmatched ? Edit.Unmatched() : undefined, {
              preventDefault: true
            })
        ).attrs(attrs)
        return h.div(
          multiple ? sentWith(h, attrs, selected) : null,
          multiple
            ? combobox.chips(h.div.attrs(marked(classes, "chips"))).children(
                combobox.selectedItems.map(({ label, value }) =>
                  combobox.chip({ element: h.div.attrs(marked(classes, "chip")), value }).children(
                    label,
                    combobox.chipRemove({ element: h.button.attrs({ ...marked(classes, "chip-remove"), "aria-label": names.get(value) }), value })
                      .disabled(locked)
                      .children("×")
                  )
                ),
                input
              )
            : combobox.inputGroup(h.div.attrs(marked(classes, "clearable"))).children(
                input,
                combobox.clear({
                  element: h.button.attrs({ "aria-label": texts.clear, ...marked(classes, "clear") })
                })?.disabled(locked).children("×")
              ),
          combobox.positioner(h.div.attrs(marked(classes, "positioner"))).children(
            combobox.popup(h.div.attrs(marked(classes, "popup"))).children(
              combobox.empty(h.div.attrs(marked(classes, "empty"))).children(texts.noMatch),
              combobox.list(h.div.attr("aria-labelledby", labelId)).children(
                combobox.items.map(({ label, value }) =>
                  combobox.item({ element: h.div.attrs(marked(classes, "option")), value }).children(
                    h.span(label),
                    combobox.itemIndicator({ element: h.span.attrs(marked(classes, "option-check")), value })?.children("✓")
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

const propsOf = (f: Pick<Field<never>, "options" | "texts" | "labelId" | "attrs" | "classes">, held: ReadonlyArray<unknown>) => ({
  // As they were picked: Backspace takes out the last one.
  selected: held.flatMap((value) => f.options.find((option) => option.value === value)?.key ?? []),
  options: f.options,
  texts: f.texts,
  labelId: f.labelId,
  attrs: f.attrs,
  classes: f.classes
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
