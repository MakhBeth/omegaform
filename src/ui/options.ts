import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { emptiesToText } from "../core/draft.ts"
import { type Choice, isValue } from "../core/options.ts"
import type { Attrs, Field } from "./renderer.ts"

export const OptionProps = Schema.Struct({
  value: Schema.declare((value): value is Choice => isValue(value)),
  key: Schema.String,
  label: Schema.String,
  remove: Schema.String
})

export const NumericProps = Schema.Struct({
  min: Schema.UndefinedOr(Schema.Finite),
  max: Schema.UndefinedOr(Schema.Finite),
  step: Schema.Finite,
  largeStep: Schema.Finite,
  integer: Schema.Boolean,
  decimalSeparator: Schema.String,
  increase: Schema.String,
  decrease: Schema.String
})

export const ChoiceTextsProps = Schema.Struct({
  clear: Schema.String,
  noMatch: Schema.String,
  close: Schema.String,
  removed: Schema.String
})

/** The values of a control that the browser doesn't send by itself, or an empty one when there are none. */
export const sentWith = <M>(h: Html.H<M>, attrs: Attrs, selected: ReadonlyArray<string>) =>
  ["", ...selected].map((value) =>
    h.input.key(`sent-${value}`).attrs({ type: "hidden", name: attrs.name, value }).disabled(attrs.disabled !== undefined)
  )

/** `undefined` when an option stands for empty text, where clearing would choose it again. */
export const clearName = ({ meta, texts, value }: Pick<Field<Choice>, "meta" | "texts" | "value">): string | undefined =>
  isValue(value) && value === "" && meta !== undefined && emptiesToText(meta) ? undefined : texts.clear
