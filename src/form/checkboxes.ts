/** Any of a few, all in view. */
import type * as Public from "./input-types.ts"
import { checkboxesInput } from "../ui/inputs/checkboxes.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const checkboxes: Public.ManyInput = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(checkboxesInput, args)
