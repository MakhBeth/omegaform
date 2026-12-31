/** One of a few, all in view. */
import type * as Public from "../Input.ts"
import { radioInput } from "../ui/inputs/radio.ts"
import { choiceWith } from "./choice.ts"

/* @__NO_SIDE_EFFECTS__ */
export const radio: typeof Public.select = (...args: ReadonlyArray<unknown>) => choiceWith(radioInput, args)
