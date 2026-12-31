import { Match, Schema } from "effect"
import { Html } from "effect/ui/html"
import { nameOf } from "../core/path.ts"
import { rowPath } from "../core/state.ts"
import { type Classes, marked } from "../form/classes.ts"
import { Container, FocusControl, SummaryMessage, type SummaryView } from "../form/summary.ts"
import { type Made, Report } from "./form.ts"
import { addId } from "./rows.ts"

export { type Summary, SummaryMessage, type SummaryView, summaryWith } from "../form/summary.ts"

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
    reads: { form: { provider: Form, report: (_model, _props, id) => Report.Summary({ id: id("summary") }) } }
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
        "aria-live": "polite",
        // Without code nothing else takes people to it.
        autofocus: form.isPosted && form.errors.length > 0 ? "" : undefined
      })
      if (form.errors.length === 0) return container
      const general = new Set(form.errors.flatMap(({ message, path }) => path === "" ? [message] : []))
      const messages = new Map([...form.messages].filter(([path]) => path !== ""))
      const fields = new Map(form.fields.map((field) => [field.path, field]))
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
        const list = node?.type === "array" && node.rest !== undefined && !form.isOut(nameOf(path), node)
          ? addId(h.id("summary"), rowPath(form.state.rowKeys, path))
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
