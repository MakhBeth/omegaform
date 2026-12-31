/** Lists people add rows to and take rows from. */
import { Effect, Option, Predicate, Schema } from "effect"
import { Command, Component, Renderer, View } from "effect/ui"
import { keep, keysOf, type Removed, removedIn, without } from "../core/form/rows.ts"
import { child, parentOf, remove, segments, set } from "../core/path.ts"
import type { Path } from "../core/path.ts"
import type { Listed } from "../core/shape.ts"
import type { Fields } from "../Form.ts"
import { type Dress, marked } from "./classes.ts"
import type { ListParts, RowPart } from "../ui/rows.ts"
import { fresh, write } from "../core/form/draft.ts"
import { ask, changed, type Inside, type Message, type Model, pathIn, Root, type Step } from "./form.ts"
import { kindAt, rowIn } from "../core/form/read.ts"
import { rowsWords } from "../core/form/rows-words.ts"

const controls = ["input:not([type='hidden'])", "select", "textarea", "button", "[tabindex]"]
  .map((control) => `${control}:not(:disabled, [tabindex='-1'], [data-omega-form$='-remove'])`)
  .join()

/** Taking out a row takes its button too, and the focus with it. */
export const FocusRow = Command.make(
  "OmegaForm.focusRow",
  { args: { path: Schema.String, mark: Schema.String, inside: Schema.Boolean } },
  ({ inside, mark, path }) =>
    Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
      Effect.map(Option.map((form) => {
        // The method comes from the prototype: a control called `querySelector` would shadow it on the form.
        const drawn = "ownerDocument" in form
          ? Element.prototype.querySelector.call(form, `[data-omega-form="${mark}"][data-path="${CSS.escape(path)}"]`)
          : null
        // SAFETY: the marks are on HTML elements only, and so are the controls.
        const target = ((inside ? drawn?.querySelector(controls) : undefined) ?? drawn) as HTMLElement | null
        target?.focus()
      })),
      Effect.as(Component.noop)
    )
)

const add: Step<string, Renderer.Refs> = (model, given, form) => {
  const list = pathIn(model, given)
  if (list === undefined) return { model }
  const { keys, next } = keysOf(model, list)
  const kind = kindAt(form.ast, list, model.draft)
  const type = kind?.list && rowIn(kind.list, keys.length)
  const made = type && fresh(type)
  const row = child(list, String(keys.length))
  // A row without a value yet, such as a number, still has its place.
  const draft = set(model.draft, row, Predicate.isSymbol(made) ? undefined : made)
  return {
    model: keep(changed(form, model, draft, list), list, { keys: [...keys, next], next: next + 1 }),
    run: [FocusRow.make({ path: row, mark: "row", inside: true })]
  }
}

/** The number of the row tells two in a row apart. */
const announced = (model: Model, { left, row }: Pick<Removed, "left" | "row">): Model => {
  const { draft, shown } = model
  const removed: Removed = { draft, shown, count: (removedIn(model)?.count ?? 0) + 1, left, row }
  return { ...model, at: { ...model.at, removed: { "": removed } } }
}

const takeOut: Step<string, Renderer.Refs> = (model, given, form) => {
  const path = pathIn(model, given)
  // The second of two quick clicks.
  if (path === undefined) return { model }
  const [list, index] = [parentOf(path), Number(segments(path).at(-1))]
  const kind = kindAt(form.ast, list, model.draft)
  const moved = without(model, list, index)
  const left = keysOf(model, list).keys.length - 1
  // An optional list left without rows is emptied.
  const isEmptied = left === 0 && (kind?.optional === true || (kind?.nothing.length ?? 0) > 0)
  const draft = isEmptied ? write(form.ast, model.draft, list, undefined, form.choose) : remove(model.draft, path)
  return {
    model: announced(changed(form, moved, draft, list), { row: index + 1, left }),
    // The row that takes its place, or the one before, or the button that adds one.
    run: [left === 0
      ? FocusRow.make({ path: list, mark: "row-add", inside: false })
      : FocusRow.make({ path: child(list, String(Math.min(index, left - 1))), mark: "row", inside: false })]
  }
}

/** The form in its view, which `Rows` needs: only there are its rows. */
export interface InView<Name extends string, E, T> extends Fields<Name, E, T> {
  readonly root: unknown
}

export const dressOf = ({ form }: Inside): Dress => form.dress ?? ((part) => part)

/** The buttons that change what is on the page. */
export const buttonsFor = (inside: Inside) => (
  mark: "row-add" | "row-remove" | "section-add" | "section-remove",
  message: Message,
  attrs: Readonly<Record<string, string | undefined>>
) =>
  dressOf(inside)(inside.page.part("button", (b) =>
    b.attrs({ "data-omega-form": mark, type: "button", ...attrs })
      .disabled(inside.model.busy)
      // Leaving a field may draw its error, and move the button away before the click ends.
      .on("mousedown", () => undefined, { preventDefault: "always" })
      .on("click", message)), mark)

export const partsOf = (inside: Inside, given: string): ListParts => {
  const { form, found, model, page } = inside
  const list = pathIn(model, given)
  const id = (name: string, key: string) => page.id(name, key)
  const issue = found.find(({ path }) => path === list)
  const errorId = id("row-error", given)
  const [button, dress] = [buttonsFor(inside), dressOf(inside)]
  const error = page.part((b) =>
    b.attrs({ ...marked(form.classes ?? {}, "error"), id: errorId })
      .children(issue === undefined ? "" : form.say?.(issue, model, form, rowsWords) ?? ""))
  return {
    rows: (list === undefined ? [] : keysOf(model, list).keys).map((key, index): RowPart => {
      const at = child(list ?? given, String(index))
      // It leads to the row wherever that moves.
      const path = child(given, `#${key}`)
      const [titleId, removeId] = [id("row-title", path), id("row-remove", path)]
      const root = dress(page.part((b) =>
        b.attrs({
          "data-omega-form": "row",
          role: "group",
          "aria-labelledby": titleId,
          tabindex: "-1",
          "data-path": at
        })), "row")
      return {
        key: String(key),
        index,
        path,
        // Two lists can be in one element.
        root: withKey(root, path),
        title: dress(page.part((b) => b.attrs({ "data-omega-form": "row-title", id: titleId })), "row-title"),
        // Its own text, then the title of the row.
        remove: button("row-remove", ask(takeOut, path), { id: removeId, "aria-labelledby": `${removeId} ${titleId}` })
      }
    }),
    error: View.wrapPart(error, <B extends View.PartTarget<string>>(element: B): ReturnType<B["attr"]> | null =>
      issue === undefined ? null : error(element)),
    add: button("row-add", ask(add, given), {
      id: form.summary && `${form.summary.id}-${list}`,
      "data-path": list,
      "data-invalid": issue === undefined ? undefined : "",
      "aria-describedby": issue === undefined ? undefined : errorId
    })
  }
}

const withKey = <R>(part: View.Part<string, [], R>, key: string) =>
  View.wrapPart(part, <B extends View.PartTarget<string>>(element: B): ReturnType<B["attr"]> => {
    const built: unknown = part(element)
    // SAFETY: a part returns the builder it was given, and its `key` returns the same builder.
    return (View.isElementBuilder(built) ? built.key(key) : built) as ReturnType<B["attr"]>
  })

interface Make {
  <Name extends string, E, T>(
    form: InView<Name, E, T>
  ): <const P extends Path<E>>(path: P & Listed<E, P>) => ListParts<`${P}.${number}`>
  <const P extends string>(
    path: P
  ): <Name extends string, E, T>(
    form: InView<Name, E, T> & (P extends Path<E> ? unknown : { readonly "~NoSuchField": P })
  ) => ListParts<`${P}.${number}`>
  <Name extends string, E, T, const P extends Path<E>>(
    form: InView<Name, E, T>,
    path: P & Listed<E, P>
  ): ListParts<`${P}.${number}`>
}

/** The rows of a list, its error, and the button that adds one. */
/* @__NO_SIDE_EFFECTS__ */
export const make: Make = (...args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types of `Make` say what comes at each place, and what comes back.
  const [first, second] = args as ReadonlyArray<never>
  const parts = Predicate.isString(first)
    ? (form: Inside) => partsOf(form, first)
    : second === undefined ? (path: string) => partsOf(first!, path) : partsOf(first!, second)
  // SAFETY: and they say what comes back.
  return parts as never
}
