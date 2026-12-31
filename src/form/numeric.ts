/** What a control for numbers shows: its limits, and the texts around it. */
import { numbersOf } from "../core/form/limits.ts"
import { limitsOf } from "../core/number.ts"
import type { NumberOptions, Numeric } from "../ui/renderer.ts"
import type { Field } from "./input.ts"

export const numericOf = ({ given, kind, label, text }: Field): Numeric => {
  const checks = numbersOf(kind)
  return {
    // SAFETY: the types of these inputs take these options.
    ...limitsOf(checks, given as NumberOptions),
    integer: checks.integer,
    decimalSeparator: text("form.decimal_separator") ?? ".",
    increase: text("form.increase", { label }) ?? "",
    decrease: text("form.decrease", { label }) ?? ""
  }
}
