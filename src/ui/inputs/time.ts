import { Predicate, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { parseTime } from "../../core/time.ts"
import { marked } from "../classes.ts"
import { renderer } from "../renderer.ts"
import { typing } from "./text.ts"

const Edit = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Blurred: {} })

const Emitted = UiSchema.TaggedEnum({
  Cleared: {},
  Changed: { value: Schema.String },
  Pending: { text: Schema.String },
  Left: {}
})

const TimeText = Html.component({
  name: "OmegaFormTime",
  props: Schema.Struct({
    value: Schema.Unknown,
    pendingText: Schema.UndefinedOr(Schema.String),
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: Schema.Struct({ text: Schema.String, left: Schema.Boolean }),
  message: Edit,
  events: Emitted
}).make({
  init: () => ({ text: "", left: false }),
  update: {
    Typed: ($, { text }) => {
      const value = parseTime(text)
      const event = text.trim() === ""
        ? Emitted.Cleared()
        : value === undefined
          ? Emitted.Pending({ text })
          : Emitted.Changed({ value })
      return $.evolve({ text, left: false }).emit(event)
    },
    Blurred: ($) => $.evolve({ left: true }).emit(Emitted.Left())
  },
  view: (h, { left, text }) => {
    const { attrs, classes, pendingText, value } = h.props
    const held = Predicate.isString(value) ? value : ""
    // What was typed stays while it says the value: `2` is not rewritten as `02:00`.
    const typed = pendingText === undefined && parseTime(text) === held
    const understood = typed && left && text.trim() !== held ? held : ""
    return h.div(
      h.input
        .attrs({ ...marked(classes, "input"), type: "text", ...typing, ...attrs, name: `${attrs.name}.time` })
        .value(pendingText ?? (typed ? text : held))
        .on("input", ({ value }) => Edit.Typed({ text: value }))
        .on("blur", Edit.Blurred()),
      // Always on the page: screen readers announce what changes in an element already there.
      h.span.attrs({ role: "status", ...marked(classes, "time") }).children(understood)
    )
  }
})

export const timeInput = renderer<string>((h, field) => {
  const { attrs, blur, change, classes, clear, pendingText, pendingTime, value } = field
  return field.wrap(
    TimeText(h, {
      props: { value, pendingText, attrs, classes },
      onEmit: {
        Cleared: () => clear(),
        Changed: ({ value }) => change(value),
        Pending: ({ text }) => pendingTime(text),
        Left: () => blur()
      }
    })
  )
})
