/** Any of a few, all in view. */
import type { Choice } from "../core/options.ts"
import type * as Public from "../Input.ts"
import { checkboxesInput } from "../ui/inputs/checkboxes.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const checkboxes: Public.ChoiceInput<Public.Options, ReadonlyArray<Choice>> = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(checkboxesInput, args)
