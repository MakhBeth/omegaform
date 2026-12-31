/** Yes or no. */
import { choiceWords } from "../core/form/choice-words.ts"
import type * as Public from "./input-types.ts"
import { checkbox as renderer } from "../ui/inputs/checkbox.ts"
import { wrapBeside } from "./beside.ts"
import { drawnBy } from "./choice.ts"
import { callWith, type Kit } from "./input.ts"

const drawCheckbox = /* @__PURE__ */ drawnBy(renderer)

export const checkboxKit: Kit = { draw: drawCheckbox, wrap: wrapBeside, words: choiceWords }

/* @__NO_SIDE_EFFECTS__ */
export const checkbox: Public.Input<boolean> = (...args: ReadonlyArray<unknown>) => callWith(checkboxKit, args)
