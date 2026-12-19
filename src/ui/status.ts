import { Schema } from "effect"
import { Html } from "effect/ui/html"
import type { Trans } from "../core/validate.ts"
import type { Made } from "./form.ts"

// Screen readers don't reliably announce that a button is loading.
export const statusFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form }: Made<Name, T, E, A, R>,
  trans?: Trans
) => {
  const Status = Html.component({
    name: `${name}Status`,
    model: Schema.Null,
    message: Schema.Never,
    reads: { form: Form }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      h.p.attr("role", "status").children(h.reads.form.saving ? trans?.("form.saving") ?? "Saving…" : "")
  })

  return <M>(h: Html.H<M>) => Status(h, {})
}
