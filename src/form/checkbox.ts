/** Yes or no. */
import { choiceWords } from "../core/form/choice-words.ts"
import type * as Public from "../Input.ts"
import { checkbox as renderer } from "../ui/inputs/checkbox.ts"
import { drawnBy } from "./choice.ts"
import { callWith } from "./input.ts"

const drawCheckbox = drawnBy(renderer)

/* @__NO_SIDE_EFFECTS__ */
export const checkbox: Public.Input<boolean> = (...args: ReadonlyArray<unknown>) =>
  callWith({ draw: drawCheckbox, words: choiceWords }, args)
