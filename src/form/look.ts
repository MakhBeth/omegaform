/** How a form looks: the classes of its parts, and what is around each control. */
import { dual } from "effect/Function"
import type { Wrapper } from "../ui/renderer.ts"
import { type Classes, replaceable } from "./classes.ts"
import { fromSpec, type Spec } from "./form.ts"
import type { Wrap } from "./input.ts"

interface Styled {
  readonly form: Spec
}

/** Gives the parts of a form their classes. A second time, its classes go over the ones before, key by key. */
export const withClasses: {
  (classes: Classes): <F extends Styled>(form: F) => F
  <F extends Styled>(form: F, classes: Classes): F
} = dual(2, ({ form }: Styled, given: Classes) => {
  const classes = { ...form.classes, ...given }
  return fromSpec({ ...form, classes, dress: (part, mark) => replaceable(part, classes[mark]) })
})

const wrapWith = (wrapper: Wrapper): Wrap => (h, { form, id, label, required, says }, control, labelBeside) => {
  const drawn = wrapper(
    // SAFETY: a wrapper only puts the control somewhere, and sends nothing by itself.
    h as never,
    {
      id,
      labelId: `${id}-label`,
      label,
      labelBeside,
      optional: required || labelBeside ? undefined : form.texts?.("form.optional") ?? "optional",
      hint: says.hint,
      hintId: `${id}-hint`,
      tip: says.tip,
      tipId: `${id}-tip`,
      error: says.error || undefined,
      errorId: `${id}-error`
    },
    // Without a key, a hint that takes the place of the error draws the control again, without the focus.
    // SAFETY: as above.
    (labelBeside ? control : h.div.key("control").children(control)) as never
  )
  // SAFETY: as above.
  return drawn as never
}

/** Draws the label, hint, error and tip around each control in your own way. */
export const withWrapper: {
  (wrapper: Wrapper): <F extends Styled>(form: F) => F
  <F extends Styled>(form: F, wrapper: Wrapper): F
} = dual(2, ({ form }: Styled, wrapper: Wrapper) => fromSpec({ ...form, wrap: wrapWith(wrapper) }))
