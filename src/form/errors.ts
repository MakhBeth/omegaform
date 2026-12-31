/** A summary of what is wrong. When it is on the page, a refused submit leads people to it. */
import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer } from "effect/ui"
import { Html } from "effect/ui/html"
import { kindAt } from "../core/form/read.ts"
import { rowNumbers } from "../core/form/rows.ts"
import { marked } from "./classes.ts"
import { type Brings, FormKey, indexed, type Report, Root, type Shared } from "./form.ts"
import { labelOf } from "./input.ts"
import { Container, FocusControl, SummaryMessage, type SummaryView, summaryWith } from "./summary.ts"

// SAFETY: every host has the refs.
const FocusSummary = Command.make("OmegaForm.focusSummary", { args: { id: Schema.String } }, ({ id }) =>
  Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
    Effect.flatMap((found) => {
      const form = Option.getOrUndefined(found)
      // No DOM in a test host.
      if (form === undefined || !("getRootNode" in form)) return Effect.succeed(Component.noop)
      return Effect.sync(() => {
        // SAFETY: the form is on the page, so its root is the document or a shadow root.
        const page = form.getRootNode() as Document | ShadowRoot
        page.getElementById(id)?.focus()
        return Component.noop
      })
    })
  ))

const brings: Brings = (form, { id }) => ({ ...form, summary: { id, focus: () => [FocusSummary.make({ id })] } })

const entriesOf = ({ form, found, model, parts }: Shared, id: string) => {
  const drawn = new Map(parts.map((part) => [indexed(part.path), part]))
  const { ast } = form
  return [...Map.groupBy(found, ({ path }) => path)].flatMap(([path, [first]]) => {
    if (path === "" || first === undefined) return []
    const input = drawn.get(path)
    const kind = kindAt(ast, path, model.draft)
    const label = input?.label ?? labelOf(form, path, kind)
    const row = input?.label === undefined ? rowNumbers(ast, model.draft, path) : ""
    return [{
      path,
      label: row === "" ? label : form.texts?.("form.row_label", { label, row }) ?? `${label} (row ${row})`,
      message: form.say?.(first, model, form, input?.words) ?? "",
      id: input?.id ?? (kind?.list?.rest.length === 1 ? `${id}-${path}` : undefined)
    }]
  })
}

const generalOf = ({ form, found, model }: Shared) =>
  new Set(found.flatMap((one) => one.path === "" ? [form.say?.(one, model, form) ?? ""] : []))

// On the page also when empty: screen readers announce only what appears in an element already there.
const Errors = Html.component({
  name: "OmegaFormErrors",
  props: Schema.Struct({ view: Schema.UndefinedOr(Schema.declare((_): _ is SummaryView => true)) }),
  model: Schema.Null,
  message: SummaryMessage,
  reads: {
    form: { provider: FormKey, report: (_model, _props, id): Report => ({ path: "", id: id("summary"), brings }) }
  }
}).make({
  init: () => null,
  update: ($, { id }) => $.run(FocusControl.make({ id })),
  view: (h) => {
    const { form, found } = h.reads.form
    const classes = form.classes ?? {}
    const id = h.id("summary")
    // `tabindex` also when empty: removing it from the focused summary would drop the focus.
    const container = h.div.ref(Container)
      .attrs({ ...marked(classes, "summary"), id, tabindex: "-1", role: "alert", "aria-live": "polite" })
    if (found.length === 0) return container
    return container.children((h.props.view ?? summaryWith(classes))(h, {
      title: form.texts?.("form.includes_error") ?? "The form includes errors",
      general: [...generalOf(h.reads.form)],
      entries: entriesOf(h.reads.form, id),
      focus: (id) => SummaryMessage.ClickedField({ id })
    }))
  }
})

/** Draws what is wrong with links to the fields: `errors(h)`, or with a view of your own. */
export const errors = <M>(h: Html.H<M>, view?: SummaryView) => Errors(h, { props: { view } })
