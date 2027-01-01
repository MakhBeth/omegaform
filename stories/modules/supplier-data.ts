import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
import * as Form from "../../src/Form.ts"

const Contact = Schema.Struct({ name: Schema.NonEmptyString, phone: Schema.NonEmptyString })

const Payout = Schema.Union([
  Schema.TaggedStruct("Card", { holder: Schema.NonEmptyString }),
  Schema.TaggedStruct("Transfer", { iban: Schema.NonEmptyString.annotate({ title: "IBAN" }) })
])

export const Supplier = Schema.Struct({
  name: Schema.NonEmptyString,
  tier: Schema.Literals(["Standard", "Priority"]),
  score: Schema.Finite,
  contacts: Schema.Array(Contact).check(Schema.isMinLength(1)),
  payout: Payout,
  notes: Schema.NullOr(Schema.String)
})

export class SaveSupplier extends Command.Service<SaveSupplier>()("SaveSupplier", {
  args: { supplier: Schema.toType(Supplier) },
  success: Schema.String,
  error: Form.Rejected
}) {
  // It stands in for your server.
  static readonly layer = this.toLayer(({ supplier }) =>
    Effect.succeed(`${supplier.name}, ${supplier.score} stars, contacts: ${supplier.contacts.length}`).pipe(Effect.delay("1 second"))
  )
}

export const initial = { contacts: [{}, {}] } as const
