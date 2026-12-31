/** One or any of a long list, found by typing. The popup loads when it is drawn. */
import { memoize } from "effect/Function"
import type * as Public from "./input-types.ts"
import { autocompleteInput, autocompleteMultipleInput } from "../ui/inputs/autocomplete.ts"
import type { AnyRenderer } from "../ui/renderer.ts"
import { choiceKit, choiceWith, items } from "./choice.ts"
import type { Kit } from "./input.ts"
import { leavingFirst } from "./press.ts"

const kitFor = /* @__PURE__ */ memoize((renderer: AnyRenderer): Kit => ({
  ...choiceKit(renderer),
  brings: (form, from, page) => leavingFirst(items(form, from, page))
}))

/* @__NO_SIDE_EFFECTS__ */
export const autocomplete: Public.ChoiceInput = (...args: ReadonlyArray<unknown>) =>
  choiceWith(autocompleteInput, args, kitFor)

/* @__NO_SIDE_EFFECTS__ */
export const autocompleteMultiple: Public.ManyInput = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(autocompleteMultipleInput, args, kitFor)
