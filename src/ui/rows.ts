import { Schema } from "effect"
import { type Component, View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { child } from "../core/path.ts"
import { indexPath, type Row, rowPath, rows } from "../core/state.ts"
import { type Classes, type Mark, marked, replaceable } from "../form/classes.ts"
import type { Shared } from "./field.ts"

type Replaceable<Tag extends string> = ReturnType<typeof replaceable<Tag, never>>

export type RowPart<Path extends string = string> = {
  /** Stays the same when other rows are removed. `root` already sets it. */
  readonly key: string
  /** Zero-based, for a title or to read `values.people?.[index]`. It changes when an earlier row is removed. */
  readonly index: number
  /**
   * For `Input`, `array`, `tag` and `write`: `` Input(h, `${row.path}.name`) ``. It holds the row's key, not its index,
   * so don't use it to read `values`.
   */
  readonly path: Path
  /** The container of the row: `row.root(h.fieldset)`. It becomes a group named by `title`. */
  readonly root: Replaceable<string>
  /** The title of the row, such as "Person 2". Required: it names `root` and `remove`. */
  readonly title: Replaceable<string>
  /** The button that removes the row. Write only the verb: screen readers add the title, "Remove Person 2". */
  readonly remove: Replaceable<"button">
}

export type ListParts<Path extends string = string> = {
  readonly rows: ReadonlyArray<RowPart<Path>>
  /** The error of the list itself, such as "Add at least 2". It renders nothing if there is no error. */
  readonly error: OptionalPart
  /** The button that adds an empty row at the end. Render it even at the maximum: submitting reports what to fix. */
  readonly add: Replaceable<"button">
}

type OptionalPart =
  & (<B extends View.PartTarget<string>>(element: B) => ReturnType<B["attr"]> | null)
  & Pick<Replaceable<string>, "~R">

/** Adds and takes out rows. `added` gets the path of the list, `removed` the one of the row, both with row keys. */
interface RowMessages<Msg> {
  readonly added: (path: string) => Msg
  readonly removed: (path: string) => Msg
}

/** The summary links a list to its `add`, and only the two of them together know this id. */
export const addId = (prefix: string, listPath: string): string => `${prefix}-add-${listPath.replaceAll("#", "")}`

const within = (form: HTMLFormElement, selector: string): HTMLElement | null =>
  // SAFETY: the selectors here match HTML elements only. The method comes from the prototype because a control
  // called `querySelector` would shadow it on the form.
  Element.prototype.querySelector.call(form, selector) as HTMLElement | null

export const RowTarget = Schema.Literals(["row", "control", "add", "section", "section-add"])
export type RowTarget = typeof RowTarget.Type

const targetMarks = {
  row: "row",
  control: "row",
  add: "row-add",
  section: "section",
  "section-add": "section-add"
} as const satisfies Record<RowTarget, Mark>

// A row that holds a list of its own has the same path as the `add` of that list.
const drawnAt = (form: HTMLFormElement, to: RowTarget, path: string) =>
  within(form, `[data-omega-form="${targetMarks[to]}"][data-path="${CSS.escape(path)}"]`)

const controls = ["input:not([type='hidden'])", "select", "textarea", "button", "[tabindex]"]
  .map((control) =>
    `${control}:not(:disabled, [tabindex='-1'], [data-omega-form='row-remove'], [data-omega-form='section-remove'])`
  )
  .join()

// Without a control to take it, the row or the section itself gets the focus.
export const focusRow = (form: HTMLFormElement, path: string, to: RowTarget): void => {
  const drawn = drawnAt(form, to, path)
  const target = to === "control" || to === "section" ? drawn?.querySelector<HTMLElement>(controls) : undefined
  ;(target ?? drawn)?.focus()
}

/** The first list with an error, when no control has one. A button can't be `aria-invalid`, so the kit skips it. */
export const focusInvalidList = (form: HTMLFormElement): void => {
  if (within(form, "[aria-invalid='true']") === null) within(form, "[data-omega-form='row-add'][data-invalid]")?.focus()
}

const withKey = <R>(part: View.Part<string, [], R>, key: string) =>
  // A part can't set a key by itself: without one, a row that goes would leave its state to the next.
  View.wrapPart(part, <B extends View.PartTarget<string>>(element: B): ReturnType<B["attr"]> => {
    const built: unknown = part(element)
    // SAFETY: a part returns the builder it was given, and its `key` returns the same builder.
    return (View.isElementBuilder(built) ? built.key(key) : built) as ReturnType<B["attr"]>
  })

type OwnAttrs = Readonly<Record<string, string | undefined>>

/** The buttons and the elements that rows and sections are made of. */
export const markedPartsFor = <Msg>(
  p: Pick<Component.PartsHelper<Msg, unknown, Html.Elements>, "part">,
  saving: boolean,
  classes: Classes
) => ({
  button: (mark: "row-add" | "row-remove" | "section-add" | "section-remove", message: Msg, attrs: OwnAttrs) => {
    const { class: shared, ...own } = marked(classes, mark)
    return replaceable(
      p.part("button", (b) =>
        b.attrs({ ...own, ...attrs, type: "button" })
          .disabled(saving)
          // Leaving a field may draw its error, and move the button away before the click ends.
          .on("mousedown", () => undefined, { preventDefault: "always" })
          .on("click", message)),
      shared
    )
  },
  element: (mark: "row" | "row-title" | "section" | "section-title", attrs: OwnAttrs) => {
    const { class: shared, ...own } = marked(classes, mark)
    return replaceable(p.part((b) => b.attrs({ ...own, ...attrs })), shared)
  }
})

export const rowPartsFor = <Msg>(
  p: Pick<Component.PartsHelper<Msg, unknown, Html.Elements>, "id" | "part">,
  { messages, saving, state }: Pick<Shared, "messages" | "saving" | "state">,
  classes: Classes,
  { added, removed }: RowMessages<Msg>,
  /** The start of the ids of `add`. */
  prefix: string
) => {
  const { rowKeys } = state

  const { button, element } = markedPartsFor(p, saving, classes)

  const rowParts = (listPath: string, { index, key }: Row): RowPart => {
    const path = child(listPath, `#${key}`)
    const [titleId, removeId] = [p.id("row-title", path), p.id("row-remove", path)]
    return {
      key,
      index,
      path,
      root: withKey(
        element("row", { role: "group", "aria-labelledby": titleId, tabindex: "-1", "data-path": path }),
        key
      ),
      title: element("row-title", { id: titleId }),
      // Its own text, then the title of the row.
      remove: button("row-remove", removed(path), { id: removeId, "aria-labelledby": `${removeId} ${titleId}` })
    }
  }

  return (path: string): ListParts => {
    const at = indexPath(rowKeys, path)
    const listPath = at === undefined ? path : rowPath(rowKeys, at)
    const message = at === undefined ? undefined : messages.get(at)?.[0]
    const errorId = p.id("row-error", listPath)
    const { class: shared, ...own } = marked(classes, "error")
    const error = replaceable(p.part((b) => b.attrs({ ...own, id: errorId }).children(message ?? "")), shared)
    return {
      rows: at === undefined ? [] : rows(state, at).map((row) => rowParts(listPath, row)),
      error: View.wrapPart(error, <B extends View.PartTarget<string>>(element: B): ReturnType<B["attr"]> | null =>
        message === undefined ? null : error(element)),
      add: button("row-add", added(listPath), {
        id: addId(prefix, listPath),
        "data-path": listPath,
        "data-invalid": message === undefined ? undefined : "",
        "aria-describedby": message === undefined ? undefined : errorId
      })
    }
  }
}
