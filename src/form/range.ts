/** A slider. It can't go past its limits, which come from the schema unless they are given. */
import type * as Public from "../Input.ts"
import { numberWords } from "../core/form/number-words.ts"
import { rangeInput } from "../ui/inputs/range.ts"
import { drawnBy } from "./choice.ts"
import { callWith, type Draw, type Kit } from "./input.ts"
import { numericOf } from "./numeric.ts"

const draw = /* @__PURE__ */ drawnBy(rangeInput)

const drawRange: Draw = (h, field) => draw(h, { ...field, numeric: numericOf(field) })

export const rangeKit: Kit = { draw: drawRange, words: numberWords }

/* @__NO_SIDE_EFFECTS__ */
export const range: typeof Public.number = (...args: ReadonlyArray<unknown>) => callWith(rangeKit, args)
