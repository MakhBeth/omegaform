/** What screen readers hear about a form: that it saves, and that a row is gone. */
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { justRemoved } from "../core/form/rows.ts"
import { marked } from "./classes.ts"
import { FormKey, mustBe, nameOfForm } from "./form.ts"
import type { Drawn } from "./input-types.ts"
import type { Fields } from "./types.ts"

// Screen readers don't reliably announce that a button is loading.
const Status = Html.component({
  name: "OmegaFormStatus",
  props: Schema.Struct({ of: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { form: FormKey }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { form, model } = h.reads.form
    mustBe(form, h.props.of, "Feedback.status")
    const container = h.p.attrs({ ...marked(form.classes ?? {}, "status"), role: "status" })
    if (model.busy) return container.children(form.texts?.("form.saving") ?? "Saving…")
    const removed = justRemoved(model)
    if (removed === undefined) return container
    const { count, left, row } = removed
    return container.children(
      // The same words twice in a row are announced only in a new element.
      h.span.key(`${count}`).children(
        form.texts?.("form.row_removed", { row, left }) ?? `Row ${row} removed, ${left} left`
      )
    )
  }
})

/** Tells screen readers that the form saves, or that a row is gone. Draw it always: they hear what changes in it. */
export const status = <Name extends string, E, T>(form: Fields<Name, E, T>): Drawn<Name> =>
  // SAFETY: the elements are the ones of any view, and it finds the form above it, which the types name.
  Status(Html.tags as never, { props: { of: nameOfForm(form) } }) as never
