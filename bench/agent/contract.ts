import { Schema } from "effect"
import { Command } from "effect/ui"
import { OmegaForm } from "../../src/index.ts"

export const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  phone: Schema.NonEmptyString
}).annotate({ title: "Contact" })

export const Payout = Schema.Union([
  Schema.TaggedStruct("Card", { holder: Schema.NonEmptyString }),
  Schema.TaggedStruct("Transfer", { iban: Schema.NonEmptyString.annotate({ title: "IBAN" }) })
])

export const Supplier = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  tier: Schema.Literals(["Standard", "Priority"]),
  contacts: Schema.Array(Contact).check(Schema.isMinLength(1)),
  payout: Payout,
  notes: Schema.NullOr(Schema.String)
})

export type Supplier = typeof Supplier.Type

export const initialSupplier = {
  name: "Ada",
  contacts: [{ name: "Ada", phone: "555 0100" }]
} as const

export class SaveSupplier extends Command.Service<SaveSupplier>()("SaveSupplier", {
  args: { supplier: Schema.toType(Supplier) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {}
