import { Predicate } from "effect"
import type { Component } from "effect/ui"
import type { TransInput } from "../core/trans.ts"
import type { Readable } from "../form/language.ts"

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
