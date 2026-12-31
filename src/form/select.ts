/** One of a list, with a button that empties it. */
import type * as Public from "./input-types.ts"
import { selectInput } from "../ui/inputs/select.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const select: Public.ChoiceInput = (...args: ReadonlyArray<unknown>) => choiceWith(selectInput, args)
