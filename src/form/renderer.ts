/** A renderer of your own gets everything there is to know about its field. */
import { SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import { everyWord } from "../core/form/all.ts"
import { isHalfDate } from "../core/form/date-words.ts"
import { HalfDate, HalfNumber, HalfTime } from "../core/form/half.ts"
import { metaOf } from "../core/form/meta.ts"
import { isHalfNumber } from "../core/form/number-words.ts"
import { endOf, placesAt } from "../core/form/read.ts"
import { startsIn } from "../core/form/starts.ts"
import { isHalfTime } from "../core/form/time-words.ts"
import type { DateParts } from "../core/date.ts"
import type * as Public from "../Input.ts"
import type { AnyRenderer, Renderer } from "../ui/renderer.ts"
import { branchesOr, branching, isNeeded } from "./branch.ts"
import { choicesOf, drawnBy, items } from "./choice.ts"
import { days } from "./date.ts"
import type { Brings, Model, Spec } from "./form.ts"
import { callWith, type Draw, type Field, type Kit } from "./input.ts"
import { numericOf } from "./numeric.ts"
import { unions } from "./unions.ts"

/** The three names of the inputs of a date. */
const datesOf = ({ text }: Field): DateParts => ({
  day: text("form.day") ?? "day",
  month: text("form.month") ?? "month",
  year: text("form.year") ?? "year"
})

const isNumeric = ({ kind }: Field) => kind?.leaves.slice(0, 1).some((leaf) => AST.isNumber(endOf(leaf))) === true

/** What a control needs that keeps its own text, such as when to drop it, and the metadata of its field. */
export const around = (form: Spec, model: Model, path: string) => {
  const [place] = placesAt(form.ast, path, model.draft)
  return [startsIn(model), place && metaOf(place), ...branchesOr(form, model, path)] as const
}

export const drawnWhole = (kindName: string, renderer: AnyRenderer): Draw => {
  const draw = drawnBy(renderer)
  return (h, given) => {
    const field = { ...given, ...branching(given) }
    const { attrs, change, id, more, says, value } = field
    // SAFETY: `around` made it.
    const [start, meta, ...choices] = more as ReturnType<typeof around>
    const pending = (isHalfNumber(value) && isNumeric(field)) || isHalfTime(value) ? value : undefined
    const all = {
      ...field,
      kind: kindName,
      hint: says.hint,
      tip: says.tip,
      errors: says.error ? [says.error] : [],
      hintId: `${id}-hint`,
      tipId: `${id}-tip`,
      errorId: `${id}-error`,
      saving: field.busy,
      meta,
      start,
      attrs,
      value: pending === undefined && !isHalfDate(value) ? value : undefined,
      pendingText: pending?.text,
      pendingNumber: (text: string) => change(HalfNumber.make({ text })),
      pendingTime: (text: string) => change(HalfTime.make({ text })),
      pendingParts: isHalfDate(value) ? value.parts : undefined,
      pendingDate: (parts: DateParts) => change(HalfDate.make({ parts })),
      dateLabels: datesOf(field),
      numeric: isNumeric(field) ? numericOf(field) : undefined,
      ...choicesOf({ ...field, more: choices })
    }
    // SAFETY: `drawnBy` hands all of it to the renderer, whose type says what is there.
    return draw(h, all as never)
  }
}

/** What the values of any input need. */
export const brings: Brings = (form, from, page) => days(unions(items(form, from, page)), from, page)

const ownKit = memoize((renderer: AnyRenderer): Kit => ({
  draw: drawnWhole("own", renderer),
  words: everyWord,
  brings,
  more: around,
  required: isNeeded
}))

/** An input of your own, which edits a `V`: the encoded value of the field. */
/* @__NO_SIDE_EFFECTS__ */
export const make = <V>(render: Renderer<V>["render"]): Public.Input<V> => {
  const renderer = { render }
  return (...args: ReadonlyArray<unknown>) => callWith(ownKit(renderer), args)
}
