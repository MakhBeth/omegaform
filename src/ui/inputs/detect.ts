import type { Node } from "../../core/meta.ts"

/** The kind that draws a field when nobody gives one. */
export const detect = (node: Node | undefined): string => {
  if (node?.type === "string") return node.format === "email" ? "email" : "string"
  if (node?.type === "number" || node?.type === "boolean") return node.type
  if (node?.type === "select") return "radio"
  if (node?.type === "array" && (node.rest?.type === "select" || node.rest?.type === "boolean")) return "checkboxes"
  if (node?.type === "date" && node.encoded !== "Date") return node.encoded === "iso" ? "date" : "string"
  return "unknown"
}
