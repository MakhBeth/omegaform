import { Effect, Match, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { lookup } from "../core/meta.ts"
import { drawsList, outline } from "../core/outline.ts"
import { nameOf } from "../core/path.ts"
import { rowPath } from "../core/state.ts"
import { drawable } from "./autogen.ts"
import { type Classes, marked } from "./classes.ts"
import type { Made } from "./form.ts"
import { addId } from "./rows.ts"

export const SummaryMessage = UiSchema.TaggedEnum({ ClickedField: { id: Schema.String } })

export interface Summary {
  readonly title: string
  readonly general: ReadonlyArray<string>
  readonly entries: ReadonlyArray<{
    readonly path: string
    readonly label: string
    readonly message: string
    /** The id of the control when it is on the page, or of the button that adds rows to a list. */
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
  { Form, readField, root }: Made<Name, T, E, A, R>,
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
      const hasList = [...messages.keys()].some((path) =>
        !fields.has(path) && lookup(root, path, form.state.draft)?.type === "array"
      )
      const outlines = hasList
        ? form.generated.map((options) =>
            outline(root, form.state, { ...options, drawn: new Set(options.drawn), drawable })
          )
        : []
      const entries = [...messages].map(([path, [message = ""]]) => {
        const drawn = fields.get(path)
        const field = readField(form, path, { label: drawn === undefined ? form.labels[nameOf(path)] : drawn.label })
        const { label, node } = field
        const rows = field.row()
        const row = Match.value(drawn?.label === undefined ? "all" : drawn.rowsToAdd).pipe(
          Match.when("all", () => rows),
          Match.when("outer", () => rows.split(".").slice(0, -1).join(".")),
          Match.when("none", () => ""),
          Match.exhaustive
        )
        const keyed = rowPath(form.state.rowKeys, path)
        const hasAdd = outlines.length === 0 || outlines.some((blocks) => drawsList(blocks, keyed))
        const list = node?.type === "array" && node.rest !== undefined && hasAdd
          ? addId(h.id("summary"), keyed)
          : undefined
        return {
          path,
          label: row === ""
            ? label
            : form.trans?.("form.row_label", { label, row }) ?? `${label} (row ${row})`,
          message,
          id: drawn?.id ?? list
        }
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
