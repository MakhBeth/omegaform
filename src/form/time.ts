/** A time as people write it, such as `2.30pm`. The value is `14:30`. */
import { Predicate } from "effect"
import { HalfTime, withoutHalf } from "../core/form/half.ts"
import { isHalfTime, timeWords } from "../core/form/time-words.ts"
import { parseTime } from "../core/time.ts"
import type * as Public from "./input-types.ts"
import { marked } from "./classes.ts"
import { type Brings, leave, within } from "./form.ts"
import { typing } from "./attrs.ts"
import { callWith, type Draw, type Kit } from "./input.ts"
import { keeps, keptOf, type } from "./typed.ts"

const left = /* @__PURE__ */ within<{ readonly path: string; readonly isChecked: boolean }>((
  model,
  { isChecked, path },
  form
) => {
  const { model: next } = isChecked ? leave(model, { path }, form) : { model }
  return { model: { ...next, at: { ...next.at, left: { [path]: true } } } }
})

const typeTime = /* @__PURE__ */ within<{ readonly path: string; readonly value: unknown; readonly typed: string }>((
  model,
  edit,
  form
) =>
  type({ ...model, at: { ...model.at, left: {} } }, edit, form))

const drawTime: Draw = (h, field) => {
  const { ask, classes, control, given, target: path, value, wrap } = field
  const { isLeft, typed: text } = keptOf(field)
  const held = Predicate.isString(value) ? value : ""
  // What was typed stays while it says the value: `2` is not rewritten as `02:00`.
  const typed = Predicate.isString(text) && parseTime(text) === held ? text : undefined
  const read = (text: string) => text.trim() === "" ? undefined : parseTime(text) ?? HalfTime.make({ text })
  const onInput = ({ value }: { readonly value: string }) => ask(typeTime, { path, typed: value, value: read(value) })
  return wrap(h.div(
    control(h.input.attrs({ ...marked(classes, "input"), type: "text", ...typing }))
      .value(isHalfTime(value) ? value.text : typed ?? held)
      .on("input", onInput)
      .on("change", onInput)
      .on("blur", ask(left, { path, isChecked: given.validateOnBlur === true })),
    // Always on the page: screen readers announce what changes in an element already there.
    h.span.attrs({ role: "status", ...marked(classes, "time") })
      .children(isLeft && typed !== undefined && typed.trim() !== held ? held : "")
  ))
}

const times: Brings = (form) => ({ ...form, values: withoutHalf })

export const timeKit: Kit = { draw: drawTime, keeps, words: timeWords, brings: times, mark: "time" }

/* @__NO_SIDE_EFFECTS__ */
export const time: Public.Input<string> = (...args: ReadonlyArray<unknown>) => callWith(timeKit, args)
