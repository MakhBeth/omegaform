/** How a form looks: the classes of its parts, and what is around each control. */
import { dual } from "effect/Function"
import type { Wrapper } from "../ui/renderer.ts"
import { type Classes, replaceable } from "./classes.ts"
import { fromSpec, type Spec } from "./form.ts"
import { type DrawWith, type Field, type Kit, type Wrap, wrap } from "./input.ts"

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

/**
 * Gives the controls ids of your own, for a link, a test or a script that looks for them. The label, hint and error of
 * a control get the same id with `-label`, `-hint` and `-error`. Two forms on a page need different ids.
 *
 * **Example** (Ids that stay the same)
 *
 * ```ts
 * const ContactForm = Form.make("ContactForm", Contact).pipe(
 *   Form.withMessages(Messages.english),
 *   Form.withIds((path) => `contact-${path}`)
 * )
 * ```
 */
export const withIds: {
  (idOf: (path: string) => string): <F extends Styled>(form: F) => F
  <F extends Styled>(form: F, idOf: (path: string) => string): F
} = dual(2, ({ form }: Styled, idOf: (path: string) => string) => {
  const before = form.draw ?? drawnBy
  // Again only with the ids: what was put around it stays.
  const draw: DrawWith = form.idOf === undefined
    ? (kit, h, field) => before(kit, h, identified(kit, h, field, field.form.idOf?.(field.path) ?? field.id))
    : before
  return fromSpec({ ...form, idOf, draw })
})

const drawnBy: DrawWith = (kit, h, field) => kit.draw(h, field)

const identified = (kit: Kit, h: Parameters<Wrap>[0], field: Field, id: string): Field => {
  const { form } = field
  const described = field.attrs["aria-describedby"]?.split(" ")
    .map((one) => one.startsWith(`${field.id}-`) ? id + one.slice(field.id.length) : one).join(" ")
  const attrs = { ...field.attrs, id, "aria-describedby": described }
  const next: Field = {
    ...field,
    id,
    attrs,
    control: (builder) => builder.attrs(attrs),
    wrap: (control, { labelBeside = false } = {}) => (form.wrap ?? kit.wrap ?? wrap)(h, next, control, labelBeside)
  }
  return next
}

/** Draws the label, hint, error and tip around each control in your own way. */
export const withWrapper: {
  (wrapper: Wrapper): <F extends Styled>(form: F) => F
  <F extends Styled>(form: F, wrapper: Wrapper): F
} = dual(2, ({ form }: Styled, wrapper: Wrapper) => fromSpec({ ...form, wrap: wrapWith(wrapper) }))
