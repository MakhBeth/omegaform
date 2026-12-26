import type { Component } from "effect/ui"
import { resolveTrans, type TransInput } from "../core/trans.ts"
import type { PageProvider, PageTexts } from "./form.ts"

/** Where the texts come from: `from` is a provider of the app, and `texts` gets what it shares. */
export interface TransFrom<P extends Component.Shared.Provider> {
  readonly from: P
  readonly texts: (shared: Component.Shared.Value<P>) => TransInput | undefined
}

export interface AnyTransFrom {
  readonly from: Component.Shared.Provider
  readonly texts: (shared: never) => TransInput | undefined
}

// Apart from the form, so an app that doesn't use it doesn't bundle it.
export const pageFrom = ({ from, texts }: AnyTransFrom): PageTexts => ({
  // SAFETY: for the types the read is optional, as most forms have none. `extend` adds the provider to what a form
  // requires, and at runtime it isn't optional.
  reads: { page: { provider: from as PageProvider } } as PageTexts["reads"],
  // SAFETY: `page` is what `from` shares, and `extend` checked that `texts` takes it.
  trans: ({ page }) => resolveTrans(texts(page as never))
})
