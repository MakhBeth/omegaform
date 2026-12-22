import { Schema } from "effect"
import { emptyValue } from "../core/draft.ts"
import { type Choice, isValue } from "../core/options.ts"
import type { Field } from "./renderer.ts"

export const OptionProps = Schema.Struct({
  value: Schema.declare((value): value is Choice => isValue(value)),
  key: Schema.String,
  label: Schema.String,
  remove: Schema.String
})

export const ChoiceTextsProps = Schema.Struct({
  clear: Schema.String,
  noMatch: Schema.String,
  close: Schema.String,
  removed: Schema.String
})

/** `undefined` when an option stands for empty text, where clearing would choose it again. */
export const clearName = ({ meta, texts, value }: Pick<Field<Choice>, "meta" | "texts" | "value">): string | undefined =>
  isValue(value) && value === "" && emptyValue(meta) === "" ? undefined : texts.clear
