import { type Component, View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { child } from "../core/path.ts"
import { indexPath, type Row, rowPath, rows } from "../core/state.ts"
import { type Classes, marked, replaceable } from "./classes.ts"
import type { Shared } from "./field.ts"

/** Adds and takes out rows. `added` gets the path of the list, `removed` the one of the row, both with row keys. */
interface RowMessages<Msg> {
  readonly added: (path: string) => Msg
  readonly removed: (path: string) => Msg
}

const withKey = <R>(part: View.Part<string, [], R>, key: string) =>
  // A part can't set a key by itself: without one, a row that goes would leave its state to the next.
  View.wrapPart(part, <B extends View.PartTarget<string>>(element: B): ReturnType<B["attr"]> => {
    const built: unknown = part(element)
    // SAFETY: a part returns the builder it was given, and its `key` returns the same builder.
    return (View.isElementBuilder(built) ? built.key(key) : built) as ReturnType<B["attr"]>
  })

export const rowPartsFor = <Msg>(
  p: Pick<Component.PartsHelper<Msg, unknown, Html.Elements>, "id" | "part">,
  { messages, saving, state }: Pick<Shared, "messages" | "saving" | "state">,
  classes: Classes,
  { added, removed }: RowMessages<Msg>
) => {
  const { rowKeys } = state

  const button = (mark: "row-add" | "row-remove", message: Msg, attrs: Readonly<Record<string, string | undefined>>) => {
    const { class: shared, ...own } = marked(classes, mark)
    return replaceable(
      p.part("button", (b) => b.attrs({ ...own, ...attrs, type: "button" }).disabled(saving).on("click", message)),
      shared
    )
  }

  const element = (mark: "row" | "row-title", attrs: Readonly<Record<string, string | undefined>>) => {
    const { class: shared, ...own } = marked(classes, mark)
    return replaceable(p.part((b) => b.attrs({ ...own, ...attrs })), shared)
  }

  const rowParts = (listPath: string, { index, key }: Row) => {
    const path = child(listPath, `#${key}`)
    const [titleId, removeId] = [p.id("row-title", path), p.id("row-remove", path)]
    return {
      key,
      index,
      path,
      root: withKey(element("row", { role: "group", "aria-labelledby": titleId, tabindex: "-1" }), key),
      title: element("row-title", { id: titleId }),
      // Its own text, then the title of the row.
      remove: button("row-remove", removed(path), { id: removeId, "aria-labelledby": `${removeId} ${titleId}` })
    }
  }

  return (path: string) => {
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
      add: button("row-add", added(listPath), { "aria-describedby": message === undefined ? undefined : errorId })
    }
  }
}
