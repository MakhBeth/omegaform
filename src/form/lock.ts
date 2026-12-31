import { Effect } from "effect"
import { Command } from "effect/ui"
import { ask, type Inside, type Step } from "./form.ts"
import type { InView } from "./types.ts"

const unlocked: Step<undefined> = (model) => ({ model: { ...model, busy: false } })

/** A reset leaves it running: the server still refuses, whatever is in the form. */
export const Unlock = (until: Effect.Effect<void>) =>
  Command.make("OmegaForm.unlock", {}, () => Effect.as(until, ask(unlocked, undefined)))

/** Whether a refusal of the server locks the form: see `lockedUntil` of `Form.Rejected`. */
export const isLocked = <Name extends string, E, T>(view: InView<Name, E, T>): boolean =>
  // SAFETY: the view of every form has it.
  (view as typeof view & Inside).model.busy === "locked"
