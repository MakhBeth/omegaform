import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { formatNumber, parseNumber, stepNumber } from "../../core/number.ts"
import { renderer } from "../renderer.ts"
import { typing } from "./text.ts"

const Edit = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Blurred: {},
  Stepped: { by: Schema.Finite },
  Jumped: { to: Schema.Finite },
  Clicked: { by: Schema.Finite }
})

const Emitted = UiSchema.TaggedEnum({
  Cleared: {},
  Changed: { value: Schema.Finite },
  Pending: { text: Schema.String },
  Left: {}
})

export const NumericProps = Schema.Struct({
  min: Schema.UndefinedOr(Schema.Finite),
  max: Schema.UndefinedOr(Schema.Finite),
  step: Schema.Finite,
  largeStep: Schema.Finite,
  integer: Schema.Boolean,
  negative: Schema.Boolean,
  decimalSeparator: Schema.String,
  increase: Schema.String,
  decrease: Schema.String
})

// OmegaForm has no stylesheet yet.
const hidden = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap"

const isFiniteNumber = Schema.is(Schema.Finite)

// Saving sets `disabled` in `attrs` too.
const isLocked = (attrs: Readonly<Record<string, string | undefined>>): boolean =>
  attrs.disabled !== undefined || attrs.readonly !== undefined

// Stepping from unfinished text would replace what was typed.
const isFrozen = (
  { attrs, pendingText }: {
    readonly attrs: Readonly<Record<string, string | undefined>>
    readonly pendingText: string | undefined
  }
): boolean => pendingText !== undefined || isLocked(attrs)

/** The value a step leads to, or `undefined` when there is nothing to change. */
const stepped = (
  props: Parameters<typeof isFrozen>[0] & {
    readonly numeric: typeof NumericProps.Type | undefined
    readonly value: unknown
  },
  by: number
): number | undefined => {
  const { numeric, value } = props
  // An event queued before the redraw passes the checks of the view, so they are made here too.
  if (numeric === undefined || isFrozen(props)) return undefined
  const current = isFiniteNumber(value) ? value : undefined
  const next = stepNumber(current, by, numeric)
  return next === current ? undefined : next
}

const NumberText = Html.component({
  name: "OmegaFormNumber",
  props: Schema.Struct({
    value: Schema.Unknown,
    pendingText: Schema.UndefinedOr(Schema.String),
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    numeric: Schema.UndefinedOr(NumericProps)
  }),
  model: Schema.Struct({ text: Schema.String, announced: Schema.String }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ text: "", announced: "" }),
  update: {
    Typed: ($, { text }) => {
      const value = parseNumber(text)
      const event = text.trim() === ""
        ? Emitted.Cleared()
        : value === undefined
          ? Emitted.Pending({ text })
          : Emitted.Changed({ value })
      return $.evolve({ text, announced: "" }).emit(event)
    },
    Blurred: ($) => $.emit(Emitted.Left()),
    // Computed from the props here: a handler that captured the value would lose the second of two quick clicks.
    Stepped: ($, { by }) => {
      const value = stepped($.props, by)
      return value === undefined ? $.model : $.evolve({ text: "", announced: "" }).emit(Emitted.Changed({ value }))
    },
    Jumped: ($, { to }) =>
      isFrozen($.props) || $.props.value === to
        ? $.model
        : $.evolve({ text: "", announced: "" }).emit(Emitted.Changed({ value: to })),
    // Only a button says the value: after a key the focus is on the text itself.
    Clicked: ($, { by }) => {
      const value = stepped($.props, by)
      if (value === undefined) return $.model
      const announced = formatNumber(value, $.props.numeric?.decimalSeparator ?? ".")
      return $.evolve({ text: "", announced }).emit(Emitted.Changed({ value }))
    }
  },
  view: (h, { announced, text }) => {
    const { attrs, numeric, pendingText, value } = h.props
    const current = isFiniteNumber(value) ? value : undefined
    // What was typed stays while it says the value: `1,50` is not rewritten as `1.5`.
    const shown = pendingText ?? (current === undefined
      ? ""
      : parseNumber(text) === current ? text : formatNumber(current, numeric?.decimalSeparator ?? "."))
    // Phones show no minus sign on the number keyboards.
    const inputmode = numeric === undefined || numeric.negative
      ? undefined
      : numeric.integer ? "numeric" : "decimal"
    const input = h.input
      .attrs({ type: "text", ...typing, inputmode, ...attrs })
      .value(shown)
      .on("input", ({ value }) => Edit.Typed({ text: value }))
      .on("blur", Edit.Blurred())
    if (numeric === undefined) return input
    const action = (key: string) => {
      switch (key) {
        case "ArrowUp":
          return Edit.Stepped({ by: numeric.step })
        case "ArrowDown":
          return Edit.Stepped({ by: -numeric.step })
        case "PageUp":
          return Edit.Stepped({ by: numeric.largeStep })
        case "PageDown":
          return Edit.Stepped({ by: -numeric.largeStep })
        case "Home":
          return numeric.min === undefined ? undefined : Edit.Jumped({ to: numeric.min })
        case "End":
          return numeric.max === undefined ? undefined : Edit.Jumped({ to: numeric.max })
        default:
          return undefined
      }
    }
    const button = (sign: string, label: string, by: number) =>
      h.button
        .attrs({ type: "button", tabindex: "-1", "aria-label": label, "aria-controls": attrs.id })
        .disabled(isLocked(attrs))
        .on("click", Edit.Clicked({ by }))
        .on("blur", Edit.Blurred())
        .children(sign)
    return h.div(
      button("−", numeric.decrease, -numeric.step),
      // Only a key that acts returns a message, so every other one keeps its default.
      input.on(
        "keydown",
        ({ alt, composing, ctrl, key, meta, shift }) =>
          isFrozen(h.props) || composing || alt || ctrl || meta || shift ? undefined : action(key),
        { preventDefault: true }
      ),
      button("+", numeric.increase, numeric.step),
      // A number the input no longer shows, as after a reset, is taken back so that it can be said again.
      h.span.attrs({ role: "status", style: hidden }).children(announced === shown ? announced : "")
    )
  }
})

export const numberInput = renderer<number>((h, { attrs, blur, change, clear, numeric, pendingNumber, ...field }) =>
  field.wrap(
    NumberText(h, {
      props: { value: field.value, pendingText: field.pendingText, attrs, numeric },
      onEmit: {
        Cleared: () => clear(),
        Changed: ({ value }) => change(value),
        Pending: ({ text }) => pendingNumber(text),
        Left: () => blur()
      }
    })
  )
)
