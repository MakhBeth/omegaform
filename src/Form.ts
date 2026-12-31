/**
 * Forms from a Schema.
 *
 * **Example** (A form with one field)
 *
 * ```ts
 * const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.NonEmptyString })).pipe(
 *   Form.withMessages(Messages.english)
 * )
 *
 * // In a view. `root` turns the `<form>` element you give it into this form.
 * NameForm(h, {
 *   view: ({ root, submit }) =>
 *     root(h.form).children(Input.text(NameForm, "name"), submit(h.button).children("Save"))
 * })
 * ```
 */
export type {
  Event,
  Fields,
  Form,
  InView,
  LeavingProps,
  PostedProps,
  Props,
  SaveWith,
  View
} from "./form/types.ts"

export { withoutUnfilledRows } from "./form/blank.ts"
export { withFollowInitial } from "./form/follow.ts"
export { make, type Spec, type Told, type Untold } from "./form/form.ts"
export { withHydration } from "./form/hydration.ts"
export { isLocked } from "./form/lock.ts"
export { withClasses, withIds, withWrapper } from "./form/look.ts"
export { withMessages } from "./form/messages.ts"
export { withPosts } from "./form/posted.ts"
export { Rejected } from "./form/rejected.ts"
export { clear, reset } from "./form/reset.ts"
export { withSave } from "./form/save.ts"
export { withSecrets } from "./form/secrets.ts"
export { withUnions } from "./form/unions.ts"
export { isValid } from "./form/valid.ts"
export { write } from "./form/write.ts"
