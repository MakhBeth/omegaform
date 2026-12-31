/** A number as people type it. Half a number stays as it is, and the schema refuses it. */
import { Predicate } from "effect"
import { HalfNumber } from "../core/form/half.ts"
import { isHalfNumber, numberWords } from "../core/form/number-words.ts"
import { formatNumber, parseNumber } from "../core/number.ts"
import type * as Public from "../Input.ts"
import { callWith, type Draw } from "./input.ts"
import { type } from "./typed.ts"

const drawNumber: Draw = (h, { ask, blur, control, model, path, text, value, wrap }) => {
  const typed = model.at["typed"]?.[path]
  const shown = () => {
    if (isHalfNumber(value)) return value.text
    if (!Predicate.isNumber(value)) return ""
    if (Predicate.isString(typed) && parseNumber(typed) === value) return typed
    return formatNumber(value, text("form.decimal_separator") ?? ".")
  }
  const read = (text: string) => text.trim() === "" ? undefined : parseNumber(text) ?? HalfNumber.make({ text })
  return wrap(
    control(h.input.attrs({ type: "text", inputmode: "decimal", autocomplete: "off", "data-omega-form": "input" }))
      .value(shown())
      .on("input", ({ value }) => ask(type, { path, typed: value, value: read(value) }))
      .on("blur", blur())
  )
}

/* @__NO_SIDE_EFFECTS__ */
export const number: typeof Public.number = (...args: ReadonlyArray<unknown>) =>
  callWith({ draw: drawNumber, words: numberWords }, args)
