import { Schema } from "effect"
import { Html } from "effect/ui/html"
import type { Made } from "./form.ts"

// Screen readers don't reliably announce that a button is loading.
export const statusFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form }: Made<Name, T, E, A, R>
) => {
  const Status = Html.component({
    name: `${name}Status`,
    model: Schema.Null,
    message: Schema.Never,
    reads: { form: Form }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { form } = h.reads
      return h.p.attrs({ "data-omega-form": "status", role: "status" }).children(form.saving ? form.trans?.("form.saving") ?? "Saving…" : "")
    }
  })

  return <M>(h: Html.H<M>) => Status(h, {})
}
