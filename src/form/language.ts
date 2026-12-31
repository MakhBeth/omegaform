/** Texts that change while a form is open: from its props, and from a provider of the app. */
import { Equal, Schema } from "effect"
import { mergeTrans, resolveTrans, type Trans, type TransInput } from "../core/trans.ts"
import type { Spec } from "./form.ts"
import { telling } from "./messages.ts"

/** The texts a provider of the app gives, from what it shares. */
export interface Provided {
  readonly reads: {}
  readonly trans: (reads: { readonly shared: unknown }) => Trans | undefined
}

interface Texts {
  /** What a key says when nobody else has it. */
  readonly last: Trans
  readonly trans?: TransInput | undefined
  readonly provided?: Provided | undefined
  /** Where labels are looked for first: with `"signup"`, `name` is `signup.fields.name`. */
  readonly namespace?: string | undefined
}

const general = "general.fields."

const labelledIn = (namespace: string, trans: Trans): Trans => (key, params) => {
  const own = key.startsWith(general) ? trans(`${namespace}.fields.${key.slice(general.length)}`) : undefined
  return own ?? trans(key, params)
}

const none: TransInput = {}

/** The `trans` of the props goes over the texts given here, and those go over the ones of a provider. */
export const withLanguage = (form: Spec, { last, namespace, provided, trans }: Texts): Spec => {
  const own = resolveTrans(trans)
  const told = (now: Spec, given: TransInput | undefined, reads: {}): Spec => {
    // SAFETY: with `provided` the component reads `shared`.
    const shared = provided?.trans(reads as Parameters<Provided["trans"]>[0])
    const all = mergeTrans(mergeTrans(resolveTrans(given), mergeTrans(own, shared)), last)
    return telling(now, namespace === undefined ? all : labelledIn(namespace, all))
  }
  // The same texts give the same form, or every field would be drawn again.
  const known = new WeakMap<object, { readonly shared: unknown; readonly now: Spec; readonly form: Spec }>()
  return {
    ...telling(form, last),
    props: { ...form.props, trans: Schema.optional(Schema.declare((_): _ is TransInput => true)) },
    reads: { ...form.reads, ...provided?.reads },
    live: (now, props, reads) => {
      const { trans = none }: { readonly trans?: TransInput } = props
      const { shared }: { readonly shared?: unknown } = reads
      const before = known.get(trans)
      if (before?.now === now && Equal.equals(before.shared, shared)) return before.form
      const next = told(now, trans, reads)
      known.set(trans, { shared, now, form: next })
      return next
    }
  }
}
