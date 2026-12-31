/** One or any of a long list, found by typing. The popup loads when it is drawn. */
import type { Choice } from "../core/options.ts"
import type * as Public from "../Input.ts"
import { autocompleteInput, autocompleteMultipleInput } from "../ui/inputs/autocomplete.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const autocomplete: typeof Public.select = (...args: ReadonlyArray<unknown>) =>
  choiceWith(autocompleteInput, args)

/* @__NO_SIDE_EFFECTS__ */
export const autocompleteMultiple: Public.ChoiceInput<Public.Options, ReadonlyArray<Choice>> = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(autocompleteMultipleInput, args)
