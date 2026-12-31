/** A struct that can be missing, with the buttons that add it and take it away. */
import { Predicate } from "effect"
import type { Renderer } from "effect/ui"
import { write } from "../core/form/draft.ts"
import { contains, get, type Path } from "../core/path.ts"
import type { Missable } from "../core/shape.ts"
import { ask, changed, type Inside, pathIn, type Step, within } from "./form.ts"
import { partsAt } from "./parts-at.ts"
import { buttonsFor, dressOf, FocusRow } from "./rows.ts"
import type { InView, SectionParts } from "./types.ts"

const addSection: Step<{ readonly path: string }, Renderer.Refs> = within((model, { path }, form) => ({
  model: changed(form, model, write(form.ast, model.draft, path, {}, form.choose), path),
  run: [FocusRow.make({ path, mark: "section", inside: true })]
}))

/** What the form kept about it goes too: when it comes back, nobody has written in it. */
const removeSection: Step<{ readonly path: string }, Renderer.Refs> = within((model, { path }, form) => {
  const stays = (one: string) => !contains(path, one)
  const at = Object.fromEntries(
    Object.entries(model.at).map(([name, held]) => [
      name,
      Object.fromEntries(Object.entries(held).filter(([one]) => one === "" || stays(one)))
    ])
  )
  return {
    model: changed(form, { ...model, at }, write(form.ast, model.draft, path, undefined, form.choose), path),
    run: [FocusRow.make({ path, mark: "section-add", inside: false })]
  }
})

export const sectionOf = (inside: Inside, given: string): SectionParts => {
  const { model, page } = inside
  const [button, dress] = [buttonsFor(inside), dressOf(inside)]
  const path = pathIn(model, given)
  const [titleId, removeId] = [page.id("section-title", given), page.id("section-remove", given)]
  return {
    // An unfinished value may be there too, which is no struct.
    exists: path !== undefined && Predicate.isObject(get(model.draft, path)),
    add: button("section-add", ask(addSection, { path: given, byPage: true }), { "data-path": path }),
    root: dress(
      page.part((b) => b.attrs({ "data-omega-form": "section", tabindex: "-1", "data-path": path })),
      "section"
    ),
    title: dress(page.part((b) => b.attrs({ "data-omega-form": "section-title", id: titleId })), "section-title"),
    // Its own text, then the title of the section.
    remove: button("section-remove", ask(removeSection, { path: given, byPage: true }), {
      id: removeId,
      "aria-labelledby": `${removeId} ${titleId}`
    })
  }
}

interface Optional {
  <Name extends string, E, T>(
    form: InView<Name, E, T>
  ): <const P extends Path<E>>(path: P & Missable<E, P>) => SectionParts
  <const P extends string>(
    path: P
  ): <Name extends string, E, T>(
    form: InView<Name, E, T> & (P extends Path<E> ? unknown : { readonly "~NoSuchField": P })
  ) => SectionParts
  <Name extends string, E, T, const P extends Path<E>>(
    form: InView<Name, E, T>,
    path: P & Missable<E, P>
  ): SectionParts
}

/**
 * The parts of a struct that can be missing, such as a second address: the button that adds it, or its container with
 * the button that takes it away.
 *
 * **Example** (An address people may add)
 *
 * ```ts
 * const address = Rows.optional(form, "address")
 *
 * address.exists
 *   ? address.root(h.fieldset).children(
 *     address.title(h.legend).children("Address"),
 *     Input.text(form, "address.city"),
 *     address.remove(h.button).children("Remove")
 *   )
 *   : address.add(h.button).children("Add an address")
 * ```
 */
/* @__NO_SIDE_EFFECTS__ */
export const optional: Optional = (...args: ReadonlyArray<unknown>) => partsAt(sectionOf, args)
