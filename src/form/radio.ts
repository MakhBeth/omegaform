/** One of a few, all in view. */
import type * as Public from "./input-types.ts"
import { radioInput } from "../ui/inputs/radio.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const radio: Public.ChoiceInput = (...args: ReadonlyArray<unknown>) => choiceWith(radioInput, args)
