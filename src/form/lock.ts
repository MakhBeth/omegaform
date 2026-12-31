import { Effect } from "effect"
import { Command } from "effect/ui"
import { ask, type Inside, type Step } from "./form.ts"
import type { InView } from "./types.ts"

const unlocked: Step<undefined> = (model) => ({ model: { ...model, busy: false } })

/** `switch`: the lock of a newer refusal takes the place of this one. */
export const Unlock = (until: Effect.Effect<void>) =>
  Command.make("OmegaForm.unlock", { mode: "switch" }, () => Effect.as(until, ask(unlocked, undefined)))

/** Effect finds the command by its name. Without a lock it does nothing. */
export const endLock = /* @__PURE__ */ Command.interrupt(/* @__PURE__ */ Unlock(Effect.void))

/** Whether a refusal of the server locks the form: see `lockedUntil` of `Form.Rejected`. */
export const isLocked = <Name extends string, E, T>(view: InView<Name, E, T>): boolean =>
  // SAFETY: the view of every form has it.
  (view as typeof view & Inside).model.busy === "locked"
