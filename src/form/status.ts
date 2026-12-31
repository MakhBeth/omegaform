/** What screen readers hear about a form: that it saves, and that a row is gone. */
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { removedIn } from "../core/form/rows.ts"
import { marked } from "./classes.ts"
import { FormKey } from "./form.ts"

// Screen readers don't reliably announce that a button is loading.
const Status = Html.component({
  name: "OmegaFormStatus",
  model: Schema.Null,
  message: Schema.Never,
  reads: { form: FormKey }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { form, model } = h.reads.form
    const container = h.p.attrs({ ...marked(form.classes ?? {}, "status"), role: "status" })
    if (model.busy) return container.children(form.texts?.("form.saving") ?? "Saving…")
    const removed = removedIn(model)
    if (removed === undefined || removed.draft !== model.draft) return container
    const { count, left, row } = removed
    return container.children(
      // The same words twice in a row are announced only in a new element.
      h.span.key(`${count}`).children(
        form.texts?.("form.row_removed", { row, left }) ?? `Row ${row} removed, ${left} left`
      )
    )
  }
})

export const status = <M>(h: Html.H<M>) => Status(h, {})
