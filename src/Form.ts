/**
 * Forms from a Schema.
 *
 * **Example** (A form with one field)
 *
 * ```ts
 * const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.NonEmptyString }))
 *
 * // In a view. `root` turns the `<form>` element you give it into this form.
 * NameForm(h, {
 *   view: ({ root, submit }) =>
 *     root(h.form).children(Input.text(NameForm, "name"), submit(h.button).children("Save"))
 * })
 * ```
 */
import type { Schema } from "effect"
import type { Component } from "effect/ui"
import { type Fields, formFor, type FormParts, type FormProps, type Key, nameIn } from "./ui/form.ts"
import { wrapperWith } from "./ui/wrapper.ts"

export type { Fields } from "./ui/form.ts"

/** What a form tells the page: the value people submitted. */
export type Event<T> = { readonly _tag: "Submitted"; readonly value: T }

/** What the view of a form gets: the form's elements, its state and its fields. */
export interface View<Name extends string, T, E> extends FormParts<T, E>, Fields<Name, E, T> {}

/** A form of a `T`, edited as an `E`: a component for your view, which also says what its fields are. */
export interface Form<Name extends string, T, E> extends
  Component.Headless<
    FormProps<E>,
    Event<T>,
    View<Name, T, E>,
    never,
    Component.Shared.Receives<Key<Name>>,
    Component.Shared<Name>,
    Component.Shared.Value<Key<Name>>,
    Component.Shared.Report<Key<Name>>
  >,
  Fields<Name, E, T>
{}

/**
 * Creates a form from a name and a Schema. Call it once, at the top of a module.
 *
 * @category constructors
 */
export const make = <const Name extends string, T, E>(name: Name, schema: Schema.Codec<T, E>): Form<Name, T, E> => {
  const { Form: component } = formFor(name, schema, {}, { wrapper: wrapperWith({}), classes: {} })
  // SAFETY: only what the view needs differs. The values of a form are data and need nothing, which TypeScript
  // can't work out while `T` is open.
  return Object.assign(component, nameIn<Name, E>(name)) as never
}
