import { Predicate, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { type DatePart, dateProblem, DateParts, readDate, writeDate } from "../../core/date.ts"
import { marked } from "../../form/classes.ts"
import { type Attrs, renderer } from "../renderer.ts"

const Edit = UiSchema.TaggedEnum({
  Typed: { part: Schema.Literals(["day", "month", "year"]), text: Schema.String },
  Blurred: {}
})

const Emitted = UiSchema.TaggedEnum({
  Cleared: {},
  Changed: { value: Schema.String },
  Pending: { parts: DateParts },
  Left: {}
})

const names: ReadonlyArray<DatePart> = ["day", "month", "year"]
const empty: DateParts = { day: "", month: "", year: "" }

interface Held {
  readonly value: unknown
  readonly pendingParts: DateParts | undefined
}

/** What was typed stays while it says the value: `05` is not rewritten as `5`. */
const shownParts = ({ pendingParts, value }: Held, typed: DateParts): DateParts => {
  if (pendingParts !== undefined) return pendingParts
  // Without a value nothing typed is left to keep, as after a reset.
  if (!Predicate.isString(value)) return empty
  return writeDate(typed) === value ? typed : readDate(value)
}

const onEachInput = ["inputmode", "enterkeyhint", "readonly", "form", "tabindex", "aria-required"]
const notOnGroup = new Set([
  ...onEachInput,
  "id",
  "name",
  "disabled",
  "aria-invalid",
  "autofocus",
  "autocomplete",
  "type",
  "placeholder",
  "size",
  "list"
])

const groupAttrs = (attrs: Attrs): Attrs =>
  Object.fromEntries(Object.entries(attrs).filter(([name]) => !notOnGroup.has(name)))

const inputAttrs = (attrs: Attrs, part: DatePart): Attrs => ({
  type: "text",
  inputmode: "numeric",
  ...Object.fromEntries(Object.entries(attrs).filter(([name]) => onEachInput.includes(name))),
  name: `${attrs.name}.${part}`,
  autofocus: part === "day" ? attrs.autofocus : undefined,
  autocomplete: attrs.autocomplete === "bday" ? `bday-${part}` : undefined
})

const DateFields = Html.component({
  name: "OmegaFormDate",
  props: Schema.Struct({
    value: Schema.Unknown,
    pendingParts: Schema.UndefinedOr(DateParts),
    labels: DateParts,
    labelId: Schema.String,
    errorId: Schema.String,
    attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    classes: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }),
  model: DateParts,
  message: Edit,
  events: Emitted
}).make({
  init: () => empty,
  update: {
    Typed: ($, { part, text }) => {
      // Worked out from the props here: autofill writes the three parts before the view draws again.
      const parts = { ...shownParts($.props, $.model), [part]: text }
      const value = writeDate(parts)
      const event = names.every((name) => parts[name].trim() === "")
        ? Emitted.Cleared()
        : value === undefined
          ? Emitted.Pending({ parts })
          : Emitted.Changed({ value })
      return $.evolve(parts).emit(event)
    },
    Blurred: ($) => $.emit(Emitted.Left())
  },
  view: (h, typed) => {
    const { attrs, classes, errorId, labelId, labels } = h.props
    const parts = shownParts(h.props, typed)
    // With a date that exists, what is wrong is the whole of it.
    const toFix = attrs["aria-invalid"] === "true" ? dateProblem(parts)?.parts ?? names : []
    const main = toFix[0] ?? "day"
    return h.fieldset
      .attrs({ ...marked(classes, "date"), "aria-labelledby": labelId })
      .attrs(groupAttrs(attrs))
      .disabled(attrs.disabled !== undefined)
      .on("focusout", ({ within }) => within ? undefined : Edit.Blurred())
      .children(
        names.map((part) => {
          const id = part === main ? attrs.id : `${attrs.id}-${part}`
          const partLabelId = `${attrs.id}-${part}-label`
          const invalid = toFix.includes(part)
          return h.div.key(part).attrs(marked(classes, "date-part")).children(
            h.label.attrs({ ...marked(classes, "date-label"), id: partLabelId, for: id }).children(labels[part]),
            h.input
              .attrs({
                ...marked(classes, "input"),
                ...inputAttrs(attrs, part),
                id,
                // The label of the field points at one of the inputs too, and the group already says it.
                "aria-labelledby": partLabelId,
                "aria-invalid": invalid ? "true" : undefined,
                "aria-describedby": invalid ? errorId : undefined
              })
              .value(parts[part])
              .on("input", ({ value }) => Edit.Typed({ part, text: value }))
          )
        })
      )
  }
})

export const dateInput = renderer<string>((h, f) =>
  f.wrap(
    DateFields(h, {
      props: {
        value: f.value,
        pendingParts: f.pendingParts,
        labels: f.dateLabels,
        labelId: f.labelId,
        errorId: f.errorId,
        attrs: f.attrs,
        classes: f.classes
      },
      onEmit: {
        Cleared: () => f.clear(),
        Changed: ({ value }) => f.change(value),
        Pending: ({ parts }) => f.pendingDate(parts),
        Left: () => f.blur()
      }
    })
  )
)
