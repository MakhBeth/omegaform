import { choiceWords } from "../core/form/choice-words.ts"
import type * as Public from "./input-types.ts"
import { isLocked } from "./attrs.ts"
import { wrapBeside } from "./beside.ts"
import { marked } from "./classes.ts"
import { callWith, type Draw, type Kit } from "./input.ts"

const drawCheckbox: Draw = (h, { attrs, blur, change, classes, control, value, wrap }) =>
  wrap(
    control(h.input.key("control").attrs({ ...marked(classes, "check"), type: "checkbox" }))
      // Unticked is an answer too, and "required" says it has to be ticked.
      .attr("aria-required", undefined)
      // HTML ignores `readonly` on a checkbox.
      .disabled(isLocked(attrs))
      .checked(value === true)
      .on("change", ({ checked }) => change(checked))
      .on("blur", blur),
    { labelBeside: true }
  )

export const checkboxKit: Kit = { draw: drawCheckbox, wrap: wrapBeside, words: choiceWords }

/* @__NO_SIDE_EFFECTS__ */
export const checkbox: Public.Input<boolean> = (...args: ReadonlyArray<unknown>) => callWith(checkboxKit, args)
