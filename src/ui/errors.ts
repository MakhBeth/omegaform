import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Trans } from "../core/validate.ts"
import type { Made } from "./form.ts"

const ErrorsMessage = UiSchema.TaggedEnum({ ClickedField: { id: Schema.String } })

const Summary = Html.ref("OmegaForm.errors", "div")

/** Looks for the control from the summary's own root, so it finds it in a shadow root too. */
const FocusControl = Command.make("OmegaForm.focusControl", { args: { id: Schema.String } }, ({ id }) =>
  Renderer.Refs.use((refs) => refs.lookup(Summary)).pipe(
    Effect.map(Option.map((summary) => {
      // Nothing to focus where there is no DOM, as in a test host.
      if (!("getRootNode" in summary)) return
      // SAFETY: the summary is on the page, so its root is the document or a shadow root. Both find by id.
      const page = summary.getRootNode() as Document | ShadowRoot
      page.getElementById(id)?.focus()
    })),
    Effect.as(Component.noop)
  ))

/**
 * The summary of what is wrong: general errors first, then one entry per field with its first error. It is on
 * the page also when empty, so screen readers announce what appears in it.
 */
export const errorsFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form, readField }: Made<Name, T, E, A, R>,
  trans?: Trans
) => {
  const Errors = Html.component({
    name: `${name}Errors`,
    model: Schema.Null,
    message: ErrorsMessage,
    reads: { form: Form }
  }).make({
    init: () => null,
    update: ($, { id }) => $.run(FocusControl.make({ id })),
    view: (h) => {
      const { form } = h.reads
      const summary = h.div.ref(Summary).attrs({ role: "alert", "aria-live": "polite" })
      if (form.errors.length === 0) return summary
      const general = new Set(form.errors.flatMap(({ message, path }) => path === "" ? [message] : []))
      const paths = new Set(form.errors.flatMap(({ path }) => path === "" ? [] : [path]))
      const entries = [...paths].map((path) => {
        const drawn = form.fields.find((field) => field.path === path)
        const { errors, label } = readField(form, path, { label: drawn?.label })
        return h.li.key(path).children(
          drawn === undefined
            ? h.span(label)
            : h.button.attr("type", "button").on("click", ErrorsMessage.ClickedField({ id: drawn.id })).children(label),
          " ",
          errors[0]
        )
      })
      return summary.children(
        h.p(trans?.("form.includes_error") ?? "The form includes errors"),
        [...general].map((message) => h.p.key(message).children(message)),
        paths.size === 0 ? null : h.ul(entries)
      )
    }
  })

  return <M>(h: Html.H<M>) => Errors(h, {})
}
