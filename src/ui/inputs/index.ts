import type { Node } from "../../core/meta.ts"
import type { Builtins } from "../renderer.ts"
import { autocompleteInput, autocompleteMultipleInput } from "./autocomplete.ts"
import { checkbox } from "./checkbox.ts"
import { checkboxesInput } from "./checkboxes.ts"
import { dateInput } from "./date.ts"
import { multipleInput } from "./multiple.ts"
import { numberInput } from "./number.ts"
import { radioInput } from "./radio.ts"
import { rangeInput } from "./range.ts"
import { selectInput } from "./select.ts"
import { textInputs } from "./text.ts"
import { timeInput } from "./time.ts"

export const builtins: Builtins = {
  ...textInputs,
  date: dateInput,
  time: timeInput,
  number: numberInput,
  range: rangeInput,
  boolean: checkbox,
  radio: radioInput,
  checkboxes: checkboxesInput,
  select: selectInput,
  multiple: multipleInput,
  autocomplete: autocompleteInput,
  autocompletemultiple: autocompleteMultipleInput
}

export const detect = (node: Node | undefined): string => {
  if (node?.type === "string") return node.format === "email" ? "email" : "string"
  if (node?.type === "number" || node?.type === "boolean") return node.type
  if (node?.type === "select") return "radio"
  if (node?.type === "array" && (node.rest?.type === "select" || node.rest?.type === "boolean")) return "checkboxes"
  if (node?.type === "date" && node.encoded !== "Date") return node.encoded === "iso" ? "date" : "string"
  return "unknown"
}
