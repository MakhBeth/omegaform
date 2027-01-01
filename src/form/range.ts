import type * as Public from "./input-types.ts"
import { numberWords } from "../core/form/number-words.ts"
import { finiteIn, formatNumber } from "../core/number.ts"
import { isLocked } from "./attrs.ts"
import { marked } from "./classes.ts"
import { callWith, type Draw, type Kit } from "./input.ts"
import { numericOf } from "./numeric.ts"

const attribute = (value: number | undefined): string | undefined =>
  value === undefined ? undefined : formatNumber(value, ".")

const drawRange: Draw = (h, field) => {
  const { decimalSeparator, max, min, step } = numericOf(field)
  const current = finiteIn(field.value)
  return field.wrap(
    h.div.attrs(marked(field.classes, "range")).children(
      // The limits come before the value: the browser clamps a value to those it has at that moment.
      field.control(h.input.attrs({
        ...marked(field.classes, "slider"),
        type: "range",
        min: attribute(min),
        max: attribute(max),
        step: attribute(step)
      }))
        // A slider takes no `aria-required`, which `control` sets.
        .attrs({ "aria-required": undefined })
        // HTML ignores `readonly` on a slider; `disabled` stops it, and the draft still submits the value.
        .disabled(isLocked(field.attrs))
        .value(attribute(current) ?? "")
        .on("input", ({ value }) => field.change(Number(value)))
        .on("blur", field.blur),
      // The slider already says its value to screen readers.
      h.span.attrs({ ...marked(field.classes, "range-value"), "aria-hidden": "true" }).children(
        current === undefined ? "" : formatNumber(current, decimalSeparator)
      )
    )
  )
}

export const rangeKit: Kit = { draw: drawRange, words: numberWords }

/* @__NO_SIDE_EFFECTS__ */
export const range: Public.NumberInput = (...args: ReadonlyArray<unknown>) => callWith(rangeKit, args)
