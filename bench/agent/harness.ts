import { Deferred, Effect, type Layer } from "effect"
import { OmegaForm } from "../../src/index.ts"
import { SaveSupplier, type Supplier } from "./contract.ts"

export interface SaveHarnessOptions {
  readonly hold?: boolean
  readonly rejectEmail?: string
  readonly confirmationPrefix?: string
}

export interface SaveHarness {
  readonly calls: () => number
  readonly last: () => Supplier | undefined
  readonly waitForCall: (expectedCount: number) => Promise<void>
  readonly release: () => void
  readonly layer: Layer.Layer<SaveSupplier>
}

export const makeSaveHarness = (options: SaveHarnessOptions = {}): SaveHarness => {
  let count = 0
  let latest: Supplier | undefined
  let gate = Deferred.makeUnsafe<void>()
  const waiters: Array<{ readonly target: number; readonly resolve: () => void }> = []
  const rejectEmail = options.rejectEmail ?? "taken@example.com"
  const prefix = options.confirmationPrefix ?? "Confirmed"

  const notify = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const waiter = waiters[i]
      if (waiter !== undefined && count >= waiter.target) {
        waiters.splice(i, 1)
        waiter.resolve()
      }
    }
  }

  const answer = (supplier: Supplier): Effect.Effect<string, OmegaForm.Rejected> =>
    supplier.email === rejectEmail
      ? Effect.fail(
          new OmegaForm.Rejected({
            errors: [
              { path: "", message: "Supplier could not be saved" },
              { path: "email", message: `${supplier.email} is already registered` }
            ]
          })
        )
      : Effect.succeed(`${prefix}: ${supplier.name}`)

  return {
    calls: () => count,
    last: () => latest,
    waitForCall: (expectedCount: number) =>
      count >= expectedCount
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            waiters.push({ target: expectedCount, resolve })
          }),
    release: () => {
      const current = gate
      gate = Deferred.makeUnsafe<void>()
      Effect.runSync(Deferred.succeed(current, undefined))
    },
    layer: SaveSupplier.toLayer(({ supplier }) =>
      Effect.suspend(() => {
        count++
        latest = supplier
        notify()
        return options.hold ? Deferred.await(gate).pipe(Effect.andThen(answer(supplier))) : answer(supplier)
      })
    )
  }
}
