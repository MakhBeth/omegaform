import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"

/** What a form tells the `Leaving` above it. */
export const Unsaved = Schema.Struct({
  form: Schema.String,
  dirty: Schema.Boolean,
  saving: Schema.Boolean,
  /** The last save was refused: whoever waited for it has to hear it, even if the form is clean. */
  refused: Schema.Boolean
})

/**
 * What a `Leaving` in another, such as a dialog over a page, tells it: a new link was followed, which takes the place
 * of the one that waits, or people discard, and leave them both.
 */
export const LeavingInside = UiSchema.TaggedEnum({ AskedInside: {}, DiscardedInside: {} })

/** The last thing a `Leaving` said to what is in it. The count tells two equal ones apart. */
export const Said = Schema.Struct({ count: Schema.Finite, what: Schema.Literals(["asked", "discarded"]) })

/**
 * Apart from `Leaving`, so that a form without it doesn't bundle it. When it says `discarded`, the forms reset.
 */
export const LeavingKey = Component.sharedKey({
  name: "OmegaFormLeaving",
  schema: Said,
  message: LeavingInside,
  receives: ["AskedInside", "DiscardedInside"],
  reports: Unsaved
})
