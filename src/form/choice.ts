import { memoize } from "effect/Function"
import { choiceWords } from "../core/form/choice-words.ts"
import { listedIn, onTheList } from "../core/form/choices.ts"
import { emptied } from "../core/form/draft.ts"
import { kindOf, placesAt } from "../core/form/read.ts"
import { type ChoiceOption, optionsFor, textsFor } from "../core/options.ts"
import { segments } from "../core/path.ts"
import type { AnyRenderer, Field as ForRenderer, Renderer } from "../ui/renderer.ts"
import { type Brings, type Message, type Model, type Spec, stop } from "./form.ts"
import { callWith, type Draw, type Field, type Kit, type Options } from "./input.ts"

/** What only some renderers read. */
interface Extra extends Pick<ForRenderer<unknown>, "canClear" | "labelId" | "numeric" | "options" | "texts"> {
  readonly clear: () => Message
}

interface Given extends Options {
  readonly options?: ReadonlyArray<ChoiceOption<unknown>>
}

export const drawnBy = ({ render }: AnyRenderer) => (h: Parameters<Draw>[0], field: Field & Partial<Extra>) => {
  const all = { labelId: `${field.id}-label`, clear: () => field.change(undefined), ...field }
  // SAFETY: a renderer hands the messages of its field back, and the form reads only those.
  return render(h as never, all as never) as never
}

export const choicesOf = ({ given, label, more, text, value }: Field) => {
  // SAFETY: `offered` made it.
  const [empty, ...values] = more as Offered
  return {
    // SAFETY: the types of these inputs take `options`.
    options: optionsFor(values, (given as Given).options, value, text) ?? [],
    texts: textsFor(label, text),
    canClear: value !== "" || empty !== ""
  }
}

export const choosing = (renderer: AnyRenderer): Draw => {
  const draw = drawnBy(renderer)
  return (h, field) => draw(h, { ...field, ...choicesOf(field) })
}

export const items: Brings = (form, _, { parts }) => ({
  ...form,
  check: onTheList(form.ast, form.check, (list) => list !== "" && parts.some(({ path }) => path === list))
})

/** What an empty field would hold, and then what there is to choose from. */
export type Offered = readonly [empty: unknown, ...values: ReadonlyArray<unknown>]

/** A field of a union may be in several of its branches. */
export const offered = (form: Spec, { draft }: Model, path: string): Offered => {
  if (segments(path).at(-1) === "_tag") stop(form, `"${path}" is the choice of a union. Use Input.branch`)
  const values = placesAt(form.ast, path, draft).flatMap((place) => listedIn(kindOf(place)) ?? [])
  return [emptied(form.ast, draft, path, false)[0], ...new Set(values)]
}

export const choiceKit = memoize((renderer: AnyRenderer): Kit => ({
  draw: choosing(renderer),
  words: choiceWords,
  brings: items,
  more: offered
}))

export const choiceWith = <V>(renderer: Renderer<V>, args: ReadonlyArray<unknown>, kitFor = choiceKit): never =>
  callWith(kitFor(renderer), args)
