/** Any of a list, in a popup that loads when it is drawn. */
import type { Choice } from "../core/options.ts"
import type * as Public from "../Input.ts"
import { multipleInput } from "../ui/inputs/multiple.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const multiple: Public.ChoiceInput<Public.Options, ReadonlyArray<Choice>> = (
  ...args: ReadonlyArray<unknown>
) => choiceWith(multipleInput, args)
