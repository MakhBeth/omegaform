/** What is around a checkbox: its label comes after it, on the same line. */
import { marked } from "./classes.ts"
import { lineOf, nameOf, type Wrap, wrap } from "./input.ts"

export const wrapBeside: Wrap = (h, field, control, isBeside) =>
  isBeside
    ? h.div.attrs(marked(field.classes, "field")).children(
        lineOf(h, field, "hint"),
        h.div.key("control").attrs(marked(field.classes, "checkbox")).children(control, nameOf(h, field, null)),
        lineOf(h, field, "error"),
        lineOf(h, field, "tip")
      )
    : wrap(h, field, control, isBeside)
