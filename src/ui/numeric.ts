import { Schema } from "effect"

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
