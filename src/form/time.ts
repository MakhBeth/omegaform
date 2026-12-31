/** A time as people write it, such as `2.30pm`. The value is `14:30`. */
import { Predicate } from "effect"
import { HalfTime } from "../core/form/half.ts"
import { isHalfTime, timeWords } from "../core/form/time-words.ts"
import { parseTime } from "../core/time.ts"
import type * as Public from "../Input.ts"
import { leave, type Step } from "./form.ts"
import { callWith, type Draw, typing } from "./input.ts"
import { type } from "./typed.ts"

/** Remembers that people left the time, until they type again. */
const left: Step<{ readonly path: string; readonly isChecked: boolean }> = (model, { isChecked, path }, form) => {
  const { model: next } = isChecked ? leave(model, path, form) : { model }
  return { model: { ...next, at: { ...next.at, left: { [path]: true } } } }
}

const typeTime: Step<{ readonly path: string; readonly value: unknown; readonly typed: string }> = (
  model,
  edit,
  form
) =>
  type({ ...model, at: { ...model.at, left: {} } }, edit, form)

const drawTime: Draw = (h, { ask, control, model, options, path, value, wrap }) => {
  const held = Predicate.isString(value) ? value : ""
  const text = model.at["typed"]?.[path]
  // What was typed stays while it says the value: `2` is not rewritten as `02:00`.
  const typed = Predicate.isString(text) && parseTime(text) === held ? text : undefined
  const isLeft = model.at["left"]?.[path] === true
  const read = (text: string) => text.trim() === "" ? undefined : parseTime(text) ?? HalfTime.make({ text })
  return wrap(h.div(
    control(h.input.attrs({ type: "text", "data-omega-form": "input", ...typing }))
      .value(isHalfTime(value) ? value.text : typed ?? held)
      .on("input", ({ value }) => ask(typeTime, { path, typed: value, value: read(value) }))
      .on("blur", ask(left, { path, isChecked: options.validateOnBlur === true })),
    // Always on the page: screen readers announce what changes in an element already there.
    h.span.attrs({ role: "status", "data-omega-form": "time" })
      .children(isLeft && typed !== undefined && typed.trim() !== held ? held : "")
  ))
}

/* @__NO_SIDE_EFFECTS__ */
export const time: Public.Input<string> = (...args: ReadonlyArray<unknown>) =>
  callWith({ draw: drawTime, words: timeWords }, args)
