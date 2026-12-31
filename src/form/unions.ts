/** Unions whose branches say "empty" in different ways, and errors about which branch it is. */
import { choose, settle, tagging } from "../core/form/unions.ts"
import { fromSpec, type Spec } from "./form.ts"

export const unions = (form: Spec): Spec => ({
  ...form,
  check: tagging(form.ast, form.check),
  choose,
  settle: (ast, model, next, path) => {
    const settled = settle(ast, model, next, path)
    return form.settle?.(ast, { ...model, at: settled.at }, settled.draft, path) ?? settled
  }
})

/** The input for a branch brings this along. A form needs it for a union without a `_tag`, or without that input. */
export const withUnions = <F extends { readonly form: Spec }>({ form }: F): F =>
  // SAFETY: the form takes and gives the same values.
  fromSpec(unions(form)) as never
