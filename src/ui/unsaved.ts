import { Schema } from "effect"
import { Component } from "effect/ui"

/** What a form tells the `Leaving` above it. */
export const Unsaved = Schema.Struct({
  dirty: Schema.Boolean,
  saving: Schema.Boolean,
  /** The last save was refused: whoever waited for it has to hear it, even if the form is clean. */
  refused: Schema.Boolean
})

/**
 * Apart from `Leaving`, so that a form without it doesn't bundle it. It shares how many times people chose to discard:
 * when that changes, the forms reset.
 */
export const LeavingKey = Component.sharedKey({
  name: "OmegaFormLeaving",
  schema: Schema.Finite,
  reports: Unsaved
})
