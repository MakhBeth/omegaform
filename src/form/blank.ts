/** A form that leaves out the rows nobody filled in when it is submitted. */
import { Predicate, Result } from "effect"
import { dual } from "effect/Function"
import { type BlankRows, type Filled, isKept, keepOnly, onPage, withoutBlank } from "../core/form/blank.ts"
import { fromSpec, type Model, type Spec } from "./form.ts"
import { FocusSubmit } from "./save.ts"

interface Listed {
  readonly form: Spec
}

const leavingOut = (form: Spec, lists: BlankRows): Spec => {
  // Every part of a page that shows what is wrong asks about the same draft.
  let last: readonly [draft: unknown, filled: Filled] | undefined
  const filledIn = ({ draft }: Pick<Model, "draft">): Filled => {
    if (last === undefined || last[0] !== draft) last = [draft, withoutBlank(form.ast, draft, lists)]
    return last[1]
  }
  const check: Spec["check"] = (draft) => {
    const filled = filledIn({ draft })
    return Result.mapError(form.check(filled.draft), (all) => all.map((found) => onPage(filled, found)))
  }
  return {
    ...form,
    check,
    isBlank: (model, path) => !isKept(filledIn(model).kept, path),
    submit: (model, value, now, props) => {
      if (model.busy) return { model }
      // A default may have changed since this draft was looked at, even by another form.
      last = undefined
      // Only a valid form loses its blank rows on the page: the errors of a save name the rows it got.
      const left = Result.isSuccess(check(model.draft)) ? keepOnly(model, filledIn(model)) : model
      const next = form.submit(left, value, now, props)
      // Enter in a row left out takes the focus away with it.
      return left === model ? next : { ...next, run: [...next.run ?? [], FocusSubmit.make()] }
    }
  }
}

/** Leaves out the rows nobody filled in: those of every list, or of the ones you name, such as `people.phones`. */
export const withoutUnfilledRows: {
  (lists?: BlankRows): <F extends Listed>(form: F) => F
  <F extends Listed>(form: F, lists?: BlankRows): F
} = dual(
  (args) => Predicate.hasProperty(args[0], "form"),
  // SAFETY: the form takes and gives the same values.
  ({ form }: Listed, lists: BlankRows = "all") => fromSpec(leavingOut(form, lists)) as never
)
