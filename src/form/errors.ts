import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer } from "effect/ui"
import { Html } from "effect/ui/html"
import { endOf, type Kind, kindAt } from "../core/form/read.ts"
import { rowNumbers } from "../core/form/rows.ts"
import { rowsWords } from "../core/form/rows-words.ts"
import { nameOf } from "../core/path.ts"
import { marked } from "./classes.ts"
import type { Drawn } from "./input-types.ts"
import { type Brings, type IdOf, pathIn, perForm, Root, type Shared } from "./form.ts"
import { labelOf } from "./input.ts"
import { Container, FocusControl, SummaryMessage, type SummaryView, summaryWith } from "./summary.ts"
import type { Fields } from "./types.ts"

/** The summary opens with an animation, and moves meanwhile. */
const opening = (root: Element) =>
  root.getAnimations({ subtree: true }).flatMap((animation) =>
    animation instanceof CSSAnimation
    && animation.animationName === "omega-form-open"
    && animation.playState !== "finished"
      ? [animation.finished]
      : []
  )

/** Moves the focus once the summary stands still, unless people moved it meanwhile. */
const landOn = (page: Document | ShadowRoot, form: HTMLFormElement, id: string): Effect.Effect<void> => {
  const target = page.getElementById(id)
  if (target === null) return Effect.void
  const animations = Node.prototype.contains.call(form, target)
    ? opening(form)
    : [...opening(form), ...opening(target)]
  // A press on the button moved the focus by script, and after that the browser draws a ring on every next one.
  const land = () =>
    target.focus({ focusVisible: page.activeElement === null || page.activeElement.matches("body, :focus-visible") })
  if (animations.length === 0) return Effect.sync(land)
  const before = page.activeElement
  return Effect.promise(() => Promise.allSettled(animations)).pipe(
    Effect.andThen(Effect.sync(() => {
      if (!target.isConnected || target.childElementCount === 0) return
      const { activeElement, body } = form.ownerDocument
      if (page.activeElement === before || activeElement === null || activeElement === body) land()
    }))
  )
}

// SAFETY: every host has the refs.
const FocusSummary = Command.make("OmegaForm.focusSummary", { args: { id: Schema.String } }, ({ id }) =>
  Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
    Effect.flatMap((found) => {
      const form = Option.getOrUndefined(found)
      // No DOM in a test host.
      if (form === undefined || !("getRootNode" in form)) return Effect.succeed(Component.noop)
      // SAFETY: the form is on the page, so its root is the document or a shadow root.
      return landOn(form.getRootNode() as Document | ShadowRoot, form, id).pipe(Effect.as(Component.noop))
    })
  ))

const brings: Brings = (form, { id }) => ({ ...form, summary: { id, focus: () => [FocusSummary.make({ id })] } })

const entriesOf = ({ form, found, model, parts }: Shared, id: string) => {
  const drawn = new Map(parts.map((part) => [pathIn(model, part.path), part]))
  const { ast } = form
  const generated = parts.flatMap(({ generated, kit }) => generated === undefined ? [] : [{ ...generated, ...kit }])
  const labels = new Map(generated.flatMap(({ labels }) => [...labels]))
  const isOut = (at: string, kind: Kind | undefined) =>
    kind !== undefined && generated.length > 0
    && generated.every((one) => one.leavesOut?.(one)(nameOf(at), endOf(kind.steps)))
  return [...Map.groupBy(found, ({ path }) => path)].flatMap(([path, [first]]) => {
    if (path === "" || first === undefined) return []
    const input = drawn.get(path)
    const kind = kindAt(ast, path, model.draft)
    const label = input === undefined ? labels.get(nameOf(path)) : input.label
    const name = label ?? labelOf(form, path, kind)
    const rows = rowNumbers(ast, model.draft, path)
    const added = input?.label === undefined ? "all" : (parts.find(({ around = "" }) => pathIn(model, around) === path) ?? input).kit.rows
    const row = added === "all" ? rows : added === undefined ? "" : rows.split(".").slice(0, -1).join(".")
    return [{
      path,
      label: row === "" ? name : form.texts?.("form.row_label", { label: name, row }) ?? `${name} (row ${row})`,
      // Nothing else on the page says that a list without an input is one of rows.
      message: form.say?.(first, model, form, input === undefined ? rowsWords : input.kit.words) ?? "",
      id: (input && (form.idOf?.(path) ?? input.id)) ?? (kind?.list?.rest.length === 1 && !isOut(path, kind) ? `${id}-${path}` : undefined)
    }]
  })
}

const generalOf = ({ form, found, model }: Shared) =>
  new Set(found.flatMap((one) => one.path === "" ? [form.say?.(one, model, form) ?? ""] : []))

// On the page also when empty: screen readers announce only what appears in an element already there.
const summaryOf = /* @__PURE__ */ perForm((key) =>
  Html.component({
    name: `${key.name}Errors`,
    props: Schema.Struct({ view: Schema.UndefinedOr(Schema.declare((_): _ is SummaryView => true)) }),
    model: Schema.Null,
    message: SummaryMessage,
    reads: {
      form: { provider: key, report: (_model: null, _props: {}, id: IdOf) => ({ path: "", id: id("summary"), kit: { brings } }) }
    }
  }).make({
    init: () => null,
    update: ($, { id }) => $.run(FocusControl.make({ id })),
    view: (h) => {
      const { form, found, model } = h.reads.form
      const classes = form.classes ?? {}
      const id = h.id("summary")
      // `tabindex` also when empty: removing it from the focused summary would drop the focus.
      const container = h.div.ref(Container)
        .attrs({
          ...marked(classes, "summary"),
          id,
          tabindex: "-1",
          role: "alert",
          "aria-live": "polite",
          // Without code nothing else takes people to it.
          autofocus: "posted" in model.at && found.length > 0 ? "" : undefined
        })
      if (found.length === 0) return container
      return container.children((h.props.view ?? summaryWith(classes))(h, {
        title: form.texts?.("form.includes_error") ?? "The form includes errors",
        general: [...generalOf(h.reads.form)],
        entries: entriesOf(h.reads.form, id),
        focus: (id) => SummaryMessage.ClickedField({ id })
      }))
    }
  })
)

/**
 * Says what is wrong, with links to the fields. Draw it always: it holds nothing until there are errors, and a refused
 * submit then leads people to it.
 *
 * **Example** (A summary of your own)
 *
 * ```ts
 * Feedback.errors(form, {
 *   view: (h, { entries }) =>
 *     h.ul(entries.map(({ label, message, path }) => h.li.key(path).children(label, " ", message)))
 * })
 * ```
 */
export const errors = <Name extends string, E, T>(
  form: Fields<Name, E, T>,
  { view }: { readonly view?: SummaryView | undefined } = {}
): Drawn<Name> =>
  // SAFETY: the elements are the ones of any view, and it finds the form above it, which the types name.
  summaryOf(form)(Html.tags as never, { props: { view } }) as never
