/** One of a list, with a button that empties it. */
import type * as Public from "../Input.ts"
import { selectInput } from "../ui/inputs/select.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const select: typeof Public.select = (...args: ReadonlyArray<unknown>) => choiceWith(selectInput, args)
