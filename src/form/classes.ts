import { View } from "effect/ui"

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
  | "row"
  | "row-title"
  | "row-remove"
  | "row-add"
  | "section"
  | "section-title"
  | "section-add"
  | "section-remove"
  | "list-title"
  | "submit"
  | "summary"
  | "errors"
  | "errors-title"
  | "errors-message"
  | "errors-list"
  | "errors-link"
  | "status"

/**
 * CSS classes by part of the form. Setting `class` in the `attrs` of an `Input` replaces the shared class.
 *
 * Number and chips inputs don't use `input`: their border is on the box around them.
 *
 * @example
 * ```ts
 * { input: "rounded-md border px-3 py-2", number: "flex rounded-md border", "number-input": "px-3 py-2" }
 * ```
 */
export type Classes = { readonly [K in Mark | "number-input" | "chips-input"]?: string | undefined }

export const marked = (classes: Classes, mark: Mark, key: keyof Classes = mark) => ({
  "data-omega-form": mark,
  class: classes[key]
})

/** Gives a part the class of its mark. */
export type Dress = <Tag extends string, R>(part: View.Part<Tag, [], R>, mark: Mark) => View.Part<Tag, [], R>

/** A part adds its class to the element's: only from outside can the element's replace the shared one. */
export const replaceable = <Tag extends string, R>(part: View.Part<Tag, [], R>, shared: string | undefined) =>
  View.wrapPart(part, <B extends View.PartTarget<Tag>>(element: B): ReturnType<B["attr"]> =>
    // SAFETY: a builder's `attr` returns the same builder.
    part(View.isElementBuilder(element) && element.elementAttrs["class"] !== undefined
      ? element
      : element.attr("class", shared) as B))
