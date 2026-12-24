import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { type Classes, marked } from "./classes.ts"
import type { Made } from "./form.ts"

export const SummaryMessage = UiSchema.TaggedEnum({ ClickedField: { id: Schema.String } })

export interface Summary {
  readonly title: string
  readonly general: ReadonlyArray<string>
  readonly entries: ReadonlyArray<{
    readonly path: string
    readonly label: string
    readonly message: string
    /** The control's id, when it is on the page. */
    readonly id: string | undefined
  }>
  /** Moves the focus to a control: `.on("click", summary.focus(id), { preventDefault: true })` on a link. */
  readonly focus: (id: string) => typeof SummaryMessage.Type
}

export type SummaryView = (
  h: Html.H<typeof SummaryMessage.Type>,
  summary: Summary
) => View.Content<typeof SummaryMessage.Type>

export const summaryWith = (classes: Classes): SummaryView => (h, { entries, focus, general, title }) =>
  h.div.attrs(marked(classes, "errors")).children(
    h.p.attrs(marked(classes, "errors-title")).children(title),
    general.map((message) => h.p.key(message).attrs(marked(classes, "errors-message")).children(message)),
    entries.length === 0
      ? null
      : h.ul.attrs(marked(classes, "errors-list")).children(entries.map(({ id, label, message, path }) =>
          h.li.key(path).children(
            id === undefined
              ? h.span(label)
              : h.a
                  .attrs({ ...marked(classes, "errors-link"), href: `#${id}` })
                  .on("click", focus(id), { preventDefault: true })
                  .children(label),
            " ",
            message
          )
        ))
  )

const Container = Html.ref("OmegaForm.errors", "div")

const FocusControl = Command.make("OmegaForm.focusControl", { args: { id: Schema.String } }, ({ id }) =>
  Renderer.Refs.use((refs) => refs.lookup(Container)).pipe(
    Effect.map(Option.map((summary) => {
      // No DOM in a test host.
      if (!("getRootNode" in summary)) return
      // SAFETY: the summary is on the page, so its root is the document or a shadow root.
      const page = summary.getRootNode() as Document | ShadowRoot
      page.getElementById(id)?.focus()
    })),
    Effect.as(Component.noop)
  ))

// On the page also when empty: screen readers announce only what appears in an element already there.
export const errorsFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form, readField }: Made<Name, T, E, A, R>,
  view: SummaryView,
  classes: Classes
) => {
  const Errors = Html.component({
    name: `${name}Errors`,
    model: Schema.Null,
    message: SummaryMessage,
    reads: { form: { provider: Form, report: (_model, _props, id) => ({ _tag: "Summary", id: id("summary") }) } }
  }).make({
    init: () => null,
    update: ($, { id }) => $.run(FocusControl.make({ id })),
    view: (h) => {
      const { form } = h.reads
      // `tabindex` also when empty: removing it from the focused summary would drop the focus.
      const container = h.div.ref(Container).attrs({
        ...marked(classes, "summary"),
        id: h.id("summary"),
        tabindex: "-1",
        role: "alert",
        "aria-live": "polite"
      })
      if (form.errors.length === 0) return container
      const general = new Set(form.errors.flatMap(({ message, path }) => path === "" ? [message] : []))
      const messages = new Map([...form.messages].filter(([path]) => path !== ""))
      const fields = new Map(form.fields.map((field) => [field.path, field]))
      const entries = [...messages].map(([path, [message = ""]]) => {
        const drawn = fields.get(path)
        const { label } = readField(form, path, { label: drawn?.label })
        return { path, label, message, id: drawn?.id }
      })
      return container.children(
        view(h, {
          title: form.trans?.("form.includes_error") ?? "The form includes errors",
          general: [...general],
          entries,
          focus: (id) => SummaryMessage.ClickedField({ id })
        })
      )
    }
  })

  return <M>(h: Html.H<M>) => Errors(h, {})
}
