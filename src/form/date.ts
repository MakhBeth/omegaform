/** A date in three parts. One that is incomplete or doesn't exist stays as typed, and the schema refuses it. */
import { dateParts, dateWords, shownDate } from "../core/form/date-words.ts"
import { wholeDays } from "../core/form/days.ts"
import { HalfDate, withoutHalf } from "../core/form/half.ts"
import { type DatePart, dateProblem, writeDate } from "../core/date.ts"
import { get } from "../core/path.ts"
import type * as Public from "./input-types.ts"
import { marked } from "./classes.ts"
import { type Brings, type Next, within } from "./form.ts"
import { callWith, type Draw, type Kit } from "./input.ts"
import { keeps, keptOf, type } from "./typed.ts"

const typePart = /* @__PURE__ */ within<{
  readonly path: string
  readonly part: DatePart
  readonly text: string
}>((model, { part, path, text }, form): Next => {
  // Worked out from the state here: autofill writes the three parts before the view draws again.
  const typed = { ...shownDate(get(model.draft, path), model.at["typed"]?.[path]), [part]: text }
  const isEmpty = dateParts.every((name) => typed[name].trim() === "")
  const value = isEmpty ? undefined : writeDate(typed) ?? HalfDate.make({ parts: typed })
  return type(model, { path, value, typed }, form)
})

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

const drawDate: Draw = (h, field) => {
  const { ask, attrs, blur, classes, id: controlId, path, target, text, value, wrap } = field
  const parts = shownDate(value, keptOf(field).typed)
  const given = Object.entries(attrs)
  // With a date that exists, what is wrong is the whole of it.
  const toFix = attrs["aria-invalid"] === "true" ? dateProblem(parts)?.parts ?? dateParts : []
  const main = toFix[0] ?? "day"
  return wrap(
    h.fieldset
      .attrs({ ...marked(classes, "date"), "aria-labelledby": `${controlId}-label` })
      .attrs(Object.fromEntries(given.filter(([name]) => !notOnGroup.has(name))))
      .disabled(attrs["disabled"] !== undefined)
      .on("focusout", ({ within }) => within ? undefined : blur())
      .children(
        dateParts.map((part) => {
          // The label and the summary lead to the part to fix.
          const id = part === main ? attrs["id"] : `${attrs["id"]}-${part}`
          const labelId = `${attrs["id"]}-${part}-label`
          const isWrong = toFix.includes(part)
          return h.div.key(part).attrs(marked(classes, "date-part")).children(
            h.label.attrs({ ...marked(classes, "date-label"), id: labelId, for: id })
              .children(text(`form.${part}`) ?? part),
            h.input
              .attrs({
                ...marked(classes, "input"),
                type: "text",
                inputmode: "numeric",
                ...Object.fromEntries(given.filter(([name]) => onEachInput.includes(name))),
                name: `${path}.${part}`,
                autofocus: part === "day" ? attrs["autofocus"] : undefined,
                autocomplete: attrs["autocomplete"] === "bday" ? `bday-${part}` : undefined,
                id,
                // The label of the field points at one of the inputs too, and the group already says it.
                "aria-labelledby": labelId,
                "aria-invalid": isWrong ? "true" : undefined,
                "aria-describedby": isWrong ? `${controlId}-error` : undefined
              })
              .value(parts[part])
              .on("input", ({ value }) => ask(typePart, { path: target, part, text: value }))
          )
        })
      )
  )
}

export const days: Brings = (form) => ({
  ...form,
  check: (draft, isTaken) => form.check(wholeDays(form.ast, draft), isTaken),
  values: withoutHalf
})

export const dateKit: Kit = { draw: drawDate, keeps, words: dateWords, brings: days }

/* @__NO_SIDE_EFFECTS__ */
export const date: Public.Input<string> = (...args: ReadonlyArray<unknown>) => callWith(dateKit, args)
