import { Predicate, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { formatNumber, parseNumber } from "../../core/number.ts"
import { renderer } from "../renderer.ts"
import { typing } from "./text.ts"

const Edit = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Blurred: {} })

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

const NumberText = Html.component({
  name: "OmegaFormNumber",
  props: Schema.Struct({
    value: Schema.Unknown,
    pendingText: Schema.UndefinedOr(Schema.String),
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    numeric: Schema.UndefinedOr(NumericProps)
  }),
  model: Schema.Struct({ text: Schema.String }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ text: "" }),
  update: {
    Typed: ($, { text }) => {
      const value = parseNumber(text)
      const event = text.trim() === ""
        ? Emitted.Cleared()
        : value === undefined
          ? Emitted.Pending({ text })
          : Emitted.Changed({ value })
      return $.evolve({ text }).emit(event)
    },
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h, { text }) => {
    const { attrs, numeric, pendingText, value } = h.props
    // What was typed stays while it says the value: `1,50` is not rewritten as `1.5`.
    const shown = pendingText ?? (!Predicate.isNumber(value) || !Number.isFinite(value)
      ? ""
      : parseNumber(text) === value ? text : formatNumber(value, numeric?.decimalSeparator ?? "."))
    // Phones show no minus sign on the number keyboards.
    const inputmode = numeric === undefined || numeric.negative
      ? undefined
      : numeric.integer ? "numeric" : "decimal"
    return h.input
      .attrs({ type: "text", ...typing, inputmode, ...attrs })
      .value(shown)
      .on("input", ({ value }) => Edit.Typed({ text: value }))
      .on("blur", Edit.Blurred())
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
