/** Which branch of a union the form is on. */
import { writeBranch } from "../core/form/branch.ts"
import { choiceWords } from "../core/form/choice-words.ts"
import { kindAt, tagsOf } from "../core/form/read.ts"
import { child, parentOf } from "../core/path.ts"
import { changed, type Model, type Spec, type Step } from "./form.ts"
import { callWith, type Draw } from "./input.ts"
import { unions } from "./unions.ts"

const toBranch: Step<{ readonly path: string; readonly value: unknown }> = (model, { path, value }, form) => ({
  model: changed(form, model, writeBranch(form.ast, model.draft, path, value), parentOf(path))
})

const tagsAt = ({ ast }: Spec, { draft }: Model, path: string) => [
  ...new Set(kindAt(ast, parentOf(path), draft)?.structs.flatMap(tagsOf))
]

const drawBranch: Draw = (h, { ask, control, more, path, value, wrap }) => {
  // SAFETY: `tagsAt` made it.
  const tags = more as ReturnType<typeof tagsAt>
  return wrap(control(h.select.attr("data-omega-form", "input"))
    .value(tags.some((tag) => tag === value) ? String(value) : "")
    .on("input", ({ value }) => ask(toBranch, { path, value: tags.find((tag) => String(tag) === value) }))
    .children(
      h.option.attr("value", "").children(""),
      tags.map((tag) => h.option.key(String(tag)).attr("value", String(tag)).children(String(tag)))
    ))
}

/* @__NO_SIDE_EFFECTS__ */
export const branch = (...args: ReadonlyArray<unknown>) =>
  callWith({ draw: drawBranch, words: choiceWords, brings: unions, more: tagsAt, at: (path) => child(path, "_tag") }, args)
