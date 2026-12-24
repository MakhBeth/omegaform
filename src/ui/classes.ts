export type Mark =
  | "field"
  | "label"
  | "hint"
  | "error"
  | "tip"
  | "input"
  | "number"
  | "step"
  | "range"
  | "slider"
  | "range-value"
  | "checkbox"
  | "check"
  | "choices"
  | "choice"
  | "date"
  | "date-part"
  | "date-label"
  | "time"
  | "clearable"
  | "clear"
  | "arrow"
  | "chips"
  | "chip"
  | "chip-remove"
  | "positioner"
  | "popup"
  | "option"
  | "option-check"
  | "empty"
  | "submit"
  | "summary"
  | "errors"
  | "errors-title"
  | "errors-message"
  | "errors-list"
  | "errors-link"
  | "status"

/** The inputs of a number and of chips don't take `input`: their border is on the box around them. */
export type Classes = { readonly [K in Mark | "number-input" | "chips-input"]?: string | undefined }

export const marked = (classes: Classes, mark: Mark, key: keyof Classes = mark) => ({
  "data-omega-form": mark,
  class: classes[key]
})
