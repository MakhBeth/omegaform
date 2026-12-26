import { Schema } from "effect"
import { Component } from "effect/ui"
import type { TransInput } from "../core/trans.ts"

// Apart from `Language`, so an app that doesn't use it doesn't bundle it.
export const PageTrans = Schema.UndefinedOr(Schema.declare((_): _ is TransInput => true))

export const LanguageKey = Component.sharedKey({ name: "OmegaForm.Language", schema: PageTrans })

/** What a form requires when its base has `trans: "page"`. */
export type NeedsLanguage = Component.Shared.Of<typeof LanguageKey>

/** With `required`, a form outside `Language` isn't drawn and logs why. The types refuse it first. */
export const readLanguage = (required: boolean) => ({
  provider: LanguageKey,
  // SAFETY: for the types it is always optional. `make` adds `NeedsLanguage` when it isn't.
  optional: !required as true
})
