import type { Schema } from "effect"
import type { TransInput } from "./core/trans.ts"
import { errorsFor } from "./ui/errors.ts"
import type { Texts } from "./ui/field.ts"
import { formFor, type SaveWith } from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { statusFor } from "./ui/status.ts"

export type { MessageKey, MessageParams, Messages, Trans, TransInput } from "./core/trans.ts"
export { Rejected } from "./ui/form.ts"

const componentsFor = <const Name extends string, T, E, A, R>(
  name: Name,
  schema: Schema.Codec<T, E>,
  options: Texts & { readonly save?: SaveWith<T, A, R> | undefined }
) => {
  const made = formFor(name, schema, options)
  return {
    Form: made.Form,
    Input: inputFor(name, made),
    Errors: errorsFor(name, made),
    Status: statusFor(name, made)
  }
}

type Components<Name extends string, T, E, A, R> = ReturnType<typeof componentsFor<Name, T, E, A, R>>

/** With `save` the form saves by itself, and `Submitted` has the result. Without it, the decoded value. */
export interface Make {
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options: { readonly i18nNamespace?: string; readonly save: SaveWith<T, A, R> }
  ): Components<Name, T, E, A, R>
  <const Name extends string, T, E>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: undefined }
  ): Components<Name, T, E, T, never>
}

export const init = ({ trans }: { readonly trans?: TransInput } = {}) => {
  const make: Make = <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> | undefined }
  ) => componentsFor(name, schema, { trans, i18nNamespace: options?.i18nNamespace, save: options?.save })
  return { make }
}
