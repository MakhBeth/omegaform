import { Predicate } from "effect"
import type { Component } from "effect/ui"
import { mergeTrans, resolveTrans, type Trans, type TransInput } from "../core/trans.ts"

/** To the form, the provider of any app. */
export type TextsProvider = Component.SharedKey<"OmegaForm.texts", unknown>

/** The texts that come from a provider of the app: see `textsFrom`. The `trans` of the form goes over them. */
export interface ProviderTexts {
  /** The fixed messages under those of the provider. */
  readonly under: Trans | undefined
  readonly reads: { readonly shared: { readonly provider: TextsProvider; readonly optional: true } }
  readonly trans: (reads: { readonly shared: unknown }) => Trans | undefined
}

// Effect UI checks the same on a `reads` written by hand.
type IsReadable<P> = P extends Component.SharedKey.Selecting<infer _> ? false
  : [Component.Shared.Of<P>] extends [never] ? false
  : true

// In a union, each one has to be.
type Readable<P> = false extends IsReadable<P> ? "This shares nothing, or asks each reader which member to read" : unknown

/** Where the texts come from: `from` is a provider of the app, and `texts` gets what it shares. */
export interface TransFrom<P extends Component.Shared.Provider> {
  readonly from: P & Readable<P>
  readonly texts: (shared: Component.Shared.Value<P>) => TransInput | undefined
}

export interface AnyTransFrom {
  readonly from: Component.Shared.Provider
  readonly texts: (shared: never) => TransInput | undefined
}

export const isFrom = (trans: TransInput | AnyTransFrom | undefined): trans is AnyTransFrom =>
  Predicate.isObject(trans) && "from" in trans && "texts" in trans && Predicate.isFunction(trans.texts)

export const textsFrom = ({ from, texts }: AnyTransFrom, under: Trans | undefined): ProviderTexts => ({
  under,
  // SAFETY: for the types the read is optional, as most forms have none. `init` adds the provider to what a form
  // requires, and at runtime it isn't optional.
  reads: { shared: { provider: from as TextsProvider } } as ProviderTexts["reads"],
  // SAFETY: `shared` is what `from` shares, and `init` checked that `texts` takes it.
  trans: ({ shared }) => mergeTrans(resolveTrans(texts(shared as never)), under)
})
