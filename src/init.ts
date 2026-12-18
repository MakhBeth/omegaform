import type { Schema } from "effect"
import type { Trans } from "./core/validate.ts"
import { errorsFor } from "./ui/errors.ts"
import type { Texts } from "./ui/field.ts"
import { formFor, type SaveWith } from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { statusFor } from "./ui/status.ts"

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
    Errors: errorsFor(name, made, options.trans),
    Status: statusFor(name, made, options.trans)
  }
}

type Components<Name extends string, T, E, A, R> = ReturnType<typeof componentsFor<Name, T, E, A, R>>

/**
 * Makes the components of a form over `schema`. Call it once per form, outside any component.
 *
 * With `save`, the form saves a valid submit itself: it knows while that goes on, shows what the server
 * rejects, and emits `Submitted` with the result. Without it, `Submitted` carries the decoded value at once.
 */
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

/** Sets up OmegaForm once for an app. `trans` translates labels and messages, in English by default. */
export const init = ({ trans }: { readonly trans?: Trans } = {}) => {
  const make: Make = <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> | undefined }
  ) => componentsFor(name, schema, { trans, i18nNamespace: options?.i18nNamespace, save: options?.save })
  return { make }
}
