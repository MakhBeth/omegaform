/** What inputs share that offer something to choose from: the options given, or the ones the schema lists. */
import { memoize } from "effect/Function"
import { choiceWords } from "../core/form/choice-words.ts"
import { listedIn, onTheList } from "../core/form/choices.ts"
import { emptied } from "../core/form/draft.ts"
import { type ChoiceOption, optionsFor, textsFor } from "../core/options.ts"
import type { Params } from "../core/trans.ts"
import type { AnyRenderer, Renderer } from "../ui/renderer.ts"
import type { Model, Spec } from "./form.ts"
import { callWith, type Draw, type Options } from "./input.ts"

interface Given extends Options {
  readonly options?: ReadonlyArray<ChoiceOption<unknown>>
}

/** Draws a field with a renderer that takes what every form gives. */
export const drawnBy = ({ render }: AnyRenderer): Draw => (h, field) =>
  // SAFETY: a renderer hands the messages of its field back, and the form reads only those.
  render(h as never, { ...field, labelId: `${field.id}-label`, clear: () => field.change(undefined) } as never) as never

/** The same with options, and the names of the buttons around them. */
const choosing = memoize((renderer: AnyRenderer): Draw => (h, field) => {
  const { change, form, kind, label, more, value } = field
  // SAFETY: the types of these inputs take `options`.
  const { options } = field.given as Given
  const trans = (key: string, params?: Params) => form.texts?.(key, params, choiceWords)
  const drawn = {
    ...field,
    labelId: `${field.id}-label`,
    options: optionsFor(listedIn(kind), options, value, trans) ?? [],
    texts: textsFor(label, trans),
    canClear: value !== "" || more?.[0] !== "",
    clear: () => change(undefined)
  }
  // SAFETY: as above.
  return renderer.render(h as never, drawn as never) as never
})

const items = (form: Spec): Spec => ({ ...form, check: onTheList(form.ast, form.check) })

/** What an empty field would hold. */
const emptyAt = ({ ast }: Spec, { draft }: Model, path: string) => emptied(ast, draft, path, false)

export const choiceWith = <V>(renderer: Renderer<V>, args: ReadonlyArray<unknown>): never =>
  callWith({ draw: choosing(renderer), words: choiceWords, brings: items, more: emptyAt }, args)
