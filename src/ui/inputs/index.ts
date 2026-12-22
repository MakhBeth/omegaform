import type { Node } from "../../core/meta.ts"
import type { Builtins } from "../renderer.ts"
import { numberInput } from "./number.ts"
import { rangeInput } from "./range.ts"
import { textInputs } from "./text.ts"

export const builtins: Builtins = { ...textInputs, number: numberInput, range: rangeInput }

export const detect = (node: Node | undefined): string => {
  if (node?.type === "string") return node.format === "email" ? "email" : "string"
  if (node?.type === "number") return "number"
  return node?.type === "date" && node.encoded === "string" ? "string" : "unknown"
}
