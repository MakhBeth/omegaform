import { Schema } from "effect"
import { type Choice, isValue } from "../core/options.ts"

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
