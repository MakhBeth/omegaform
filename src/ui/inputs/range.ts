import { Schema } from "effect"
import { formatNumber } from "../../core/number.ts"
import { marked } from "../../form/classes.ts"
import { isLocked } from "../../form/attrs.ts"
import { renderer } from "../renderer.ts"

const isFiniteNumber = Schema.is(Schema.Finite)

const attribute = (value: number | undefined): string | undefined =>
  value === undefined ? undefined : formatNumber(value, ".")

export const rangeInput = renderer<number>((h, field) => {
  const { numeric } = field
  const current = isFiniteNumber(field.value) ? field.value : undefined
  return field.wrap(
    h.div.attrs(marked(field.classes, "range")).children(
      // The limits come before the value: the browser clamps a value to those it has at that moment.
      field.control(h.input.attrs({
        ...marked(field.classes, "slider"),
        type: "range",
        min: attribute(numeric?.min),
        max: attribute(numeric?.max),
        step: attribute(numeric?.step)
      }))
        // A slider takes no `aria-required`, which `control` sets.
        .attrs({ "aria-required": undefined })
        // HTML ignores `readonly` on a slider; `disabled` stops it, and the draft still submits the value.
        .disabled(isLocked(field.attrs))
        .value(attribute(current) ?? "")
        .on("input", ({ value }) => field.change(Number(value)))
        .on("blur", field.blur()),
      // The slider already says its value to screen readers.
      h.span.attrs({ ...marked(field.classes, "range-value"), "aria-hidden": "true" }).children(
        current === undefined ? "" : formatNumber(current, numeric?.decimalSeparator ?? ".")
      )
    )
  )
})
