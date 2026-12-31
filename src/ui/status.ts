import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { type Classes, marked } from "../form/classes.ts"
import type { Made } from "./form.ts"

// Screen readers don't reliably announce that a button is loading.
export const statusFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form }: Made<Name, T, E, A, R>,
  classes: Classes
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
      const { removed, saving, trans } = form
      const container = h.p.attrs({ ...marked(classes, "status"), role: "status" })
      if (saving) return container.children(trans?.("form.saving") ?? "Saving…")
      if (removed === undefined) return container
      const { left, path, row } = removed
      return container.children(
        // The same words twice in a row are announced only in a new element.
        h.span.key(path).children(trans?.("form.row_removed", { row, left }) ?? `Row ${row} removed, ${left} left`)
      )
    }
  })

  return <M>(h: Html.H<M>) => Status(h, {})
}
