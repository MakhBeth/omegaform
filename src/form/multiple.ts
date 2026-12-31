/** Any of a list, in a popup that loads when it is drawn. */
import type * as Public from "./input-types.ts"
import { multipleInput } from "../ui/inputs/multiple.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const multiple: Public.ManyInput = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(multipleInput, args)
