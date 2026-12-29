// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Command } from "effect/ui"
import { OmegaForm } from "../../src/index.ts"

const Price = Schema.Struct({ market: Schema.String, amount: Schema.FiniteFromString })
const Prices = Schema.Record(Schema.String, Schema.Struct({ market: Schema.String, amount: Schema.String }))

class SavePrice extends Command.Service<SavePrice>()("SavePrice", {
  args: { price: Schema.toType(Price) },
  success: Prices,
  error: OmegaForm.Rejected
}) {}

const save = (price: typeof Price.Type) => SavePrice.make({ price })
const form = OmegaForm.init()

export const cases = () => {
  form.make("Price", Price, { save, followInitial: true })
  form.make("Price", Price, { save, followInitial: (prices, sent) => prices[sent.market] })
  form.make("Price", Price, { save: (price) => SavePrice.make({ price }), followInitial: (prices) => prices["de"] })
  form.make("Price", Price, { save, followInitial: () => undefined })
  form.make("Price", Price, {
    save,
    followInitial: (prices) => prices["de"],
    mergeEdits: ({ current, initial, sent }) => (current.market === sent.market ? initial : current)
  })
  // @ts-expect-error the encoded amount is a string
  form.make("Price", Price, { save, mergeEdits: ({ current }) => ({ ...current, amount: 1 }) })
  // @ts-expect-error without a save there is no edit while saving
  form.make("Price", Price, { mergeEdits: ({ current }) => current })
  // @ts-expect-error the encoded amount is a string
  form.make("Price", Price, { save, followInitial: (_, { market }) => ({ market, amount: 1 }) })
  // @ts-expect-error one field, not what the form holds
  form.make("Price", Price, { save, followInitial: (prices) => prices["de"]?.amount })
  form.make("Price", Price, { followInitial: true })
  // @ts-expect-error without a save there is no answer
  form.make("Price", Price, { followInitial: () => undefined })
}
