import { memoize } from "effect/Function"
import type * as Public from "./input-types.ts"
import { autocompleteInput, autocompleteMultipleInput } from "../ui/inputs/autocomplete.ts"
import { checkboxesInput } from "../ui/inputs/checkboxes.ts"
import { multipleInput } from "../ui/inputs/multiple.ts"
import { radioInput } from "../ui/inputs/radio.ts"
import { selectInput } from "../ui/inputs/select.ts"
import type { AnyRenderer } from "../ui/renderer.ts"
import { choiceKit, choiceWith, items } from "./choice.ts"
import type { Kit } from "./input.ts"
import { leavingFirst } from "./press.ts"

type Args = ReadonlyArray<unknown>

/* @__NO_SIDE_EFFECTS__ */
export const select: Public.ChoiceInput = (...args: Args) => choiceWith(selectInput, args)

/* @__NO_SIDE_EFFECTS__ */
export const radio: Public.ChoiceInput = (...args: Args) => choiceWith(radioInput, args)

/* @__NO_SIDE_EFFECTS__ */
export const checkboxes: Public.ManyInput = (...args: Args) => choiceWith(checkboxesInput, args)

/* @__NO_SIDE_EFFECTS__ */
export const multiple: Public.ManyInput = (...args: Args) => choiceWith(multipleInput, args)

const autocompleteKit = /* @__PURE__ */ memoize((renderer: AnyRenderer): Kit => ({
  ...choiceKit(renderer),
  brings: (form, from, page) => leavingFirst(items(form, from, page))
}))

/* @__NO_SIDE_EFFECTS__ */
export const autocomplete: Public.ChoiceInput = (...args: Args) => choiceWith(autocompleteInput, args, autocompleteKit)

/* @__NO_SIDE_EFFECTS__ */
export const autocompleteMultiple: Public.ManyInput = (...args: Args) =>
  choiceWith(autocompleteMultipleInput, args, autocompleteKit)
