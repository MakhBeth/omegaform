import { Deferred, Effect, type Layer, Schema } from "effect"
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

export interface SaveHarness {
  readonly calls: () => number
  readonly last: () => Supplier | undefined
  readonly release: () => void
  readonly layer: Layer.Layer<SaveSupplier>
}

export const makeSaveHarness = (options: { readonly hold?: boolean } = {}): SaveHarness => {
  let count = 0
  let latest: Supplier | undefined
  let gate = Deferred.makeUnsafe<void>()

  const answer = (supplier: Supplier): Effect.Effect<string, OmegaForm.Rejected> =>
    supplier.email === "taken@example.com"
      ? Effect.fail(
          new OmegaForm.Rejected({
            errors: [
              { path: "", message: "Supplier could not be saved" },
              { path: "email", message: `${supplier.email} is already registered` }
            ]
          })
        )
      : Effect.succeed(`Saved ${supplier.name}`)

  return {
    calls: () => count,
    last: () => latest,
    release: () => {
      const current = gate
      gate = Deferred.makeUnsafe<void>()
      Effect.runSync(Deferred.succeed(current, undefined))
    },
    layer: SaveSupplier.toLayer(({ supplier }) =>
      Effect.suspend(() => {
        count++
        latest = supplier
        return options.hold ? Deferred.await(gate).pipe(Effect.andThen(answer(supplier))) : answer(supplier)
      })
    )
  }
}
