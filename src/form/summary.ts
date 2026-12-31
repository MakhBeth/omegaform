/** The view of a summary of errors, with links to the fields to fix. */
import { Array as Arr, Effect, Option, pipe, Schema } from "effect"
import { Command, Component, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { type Classes, marked } from "./classes.ts"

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

/**
 * Renders the content of `Errors`, only when there are errors to fix. OmegaForm still provides the outer element, which
 * announces errors and receives focus.
 *
 * @example
 * ```ts
 * const errors: OmegaForm.SummaryView = (h, { entries, focus, general }) =>
 *   h.div(
 *     general.map((message) => h.p.key(message).children(message)),
 *     entries.map(({ id, label, message, path }) =>
 *       h.p.key(path).children(
 *         id === undefined
 *           ? label
 *           : h.a.attr("href", `#${id}`).on("click", focus(id), { preventDefault: true }).children(label),
 *         ` ${message}`
 *       )
 *     )
 *   )
 * ```
 */
export type SummaryView = (
  h: Html.H<typeof SummaryMessage.Type>,
  summary: Summary
) => View.Content<typeof SummaryMessage.Type>

export const summaryWith = (classes: Classes): SummaryView => (h, { entries, focus, general, title }) =>
  h.div.attrs(marked(classes, "errors")).children(
    h.p.attrs(marked(classes, "errors-title")).children(title),
    general.map((message) => h.p.key(message).attrs(marked(classes, "errors-message")).children(message)),
    pipe(
      entries,
      Arr.map(({ id, label, message, path }) =>
        h.li.key(path).children(
          pipe(
            Option.fromUndefinedOr(id),
            Option.match({
              onNone: () => h.span(label),
              onSome: (id) =>
                h.a
                  .attrs({ ...marked(classes, "errors-link"), href: `#${id}` })
                  .on("click", focus(id), { preventDefault: true })
                  .children(label)
            })
          ),
          " ",
          message
        )
      ),
      Arr.match({
        onEmpty: () => null,
        onNonEmpty: (items) => h.ul.attrs(marked(classes, "errors-list")).children(items)
      })
    )
  )

export const Container = Html.ref("OmegaForm.errors", "div")

export const FocusControl = Command.make("OmegaForm.focusControl", { args: { id: Schema.String } }, ({ id }) =>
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
