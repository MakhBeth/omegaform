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
  | "checkbox"
  | "check"
  | "choices"
  | "choice"
  | "date"
  | "date-label"
  | "time"
  | "clear"
  | "chips"
  | "chip"
  | "chip-remove"
  | "positioner"
  | "popup"
  | "option"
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
