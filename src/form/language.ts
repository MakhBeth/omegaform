/** Texts that change while a form is open: from a provider of the app, and from the props of the form. */
import { Equal, Schema } from "effect"
import type { Component } from "effect/ui"
import { resolveTrans, type TransInput } from "../core/trans.ts"
import { fromLive, type Live, make, type Messages } from "./dictionary.ts"
import type { Spec } from "./form.ts"
import { telling } from "./messages.ts"

const none: TransInput = {}

/** The texts of a form as they are now. */
const tell: Live["tell"] = (form, { live, "~OmegaForm/Messages": trans }) => {
  const base = telling(form, trans)
  if (live === undefined) return base
  const names = Object.keys(live.reads)
  // The same texts give the same form, or every field would be drawn again.
  const known = new WeakMap<object, { readonly shared: unknown; readonly now: Spec; readonly form: Spec }>()
  return {
    ...base,
    props: { ...form.props, ...live.props },
    reads: { ...form.reads, ...live.reads },
    live: (now, props, given) => {
      // Later texts took their place.
      if (now.say !== base.say) return now
      const { trans }: { readonly trans?: TransInput } = props
      const reads = Object.fromEntries(Object.entries(given).filter(([name]) => names.includes(name)))
      const before = known.get(trans ?? none)
      if (before?.now === now && Equal.equals(before.shared, reads)) return before.form
      const next = telling(now, live.at({ trans, reads }))
      known.set(trans ?? none, { shared: reads, now, form: next })
      return next
    }
  }
}

const nothing = make(none)

/** Goes over the texts it is put on: the `trans` in the props of a form. */
export const fromProps: Messages = /* @__PURE__ */ fromLive(nothing["~OmegaForm/Messages"], {
  tell,
  props: { trans: Schema.optional(Schema.declare((_): _ is TransInput => true)) },
  reads: {},
  at: ({ trans = none }) => resolveTrans(trans)
})

// Effect UI checks the same on a `reads` written by hand.
type IsReadable<P> = P extends Component.SharedKey.Selecting<infer _> ? false
  : [Component.Shared.Of<P>] extends [never] ? false
  : true

// In a union, each one has to be.
export type Readable<P> = false extends IsReadable<P>
  ? "This shares nothing, or asks each reader which member to read"
  : unknown

let made = 0

/**
 * Messages from what a provider of the app shares, such as the language people chose. When it changes, so do the labels
 * and the errors on the page, and what people typed stays. The form then has to be under that provider.
 *
 * **Example** (The language of the app)
 *
 * ```ts
 * const messages = Messages.fromShared(Language, ({ code }) => code === "it" ? italian : undefined).pipe(
 *   Messages.orElse(Messages.english)
 * )
 * ```
 *
 * @category constructors
 */
/* @__NO_SIDE_EFFECTS__ */
export const fromShared = <P extends Component.Shared.Provider>(
  provider: P & Readable<P>,
  messages: (shared: Component.Shared.Value<P>) => Messages | undefined
): Messages<Component.Shared.Of<P>> => {
  // A form may read more than one provider.
  const name = `texts${made++}`
  return fromLive(nothing["~OmegaForm/Messages"], {
    tell,
    props: {},
    reads: { [name]: { provider } },
    at: ({ reads }) => {
      // SAFETY: the form reads the provider under this name.
      const { [name]: shared } = reads as { readonly [K in typeof name]: Component.Shared.Value<P> }
      return (shared === undefined ? nothing : messages(shared) ?? nothing)["~OmegaForm/Messages"]
    }
  })
}
