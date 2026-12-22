import type { Schema } from "effect"
import type { TransInput } from "./core/trans.ts"
import { errorsFor } from "./ui/errors.ts"
import type { Texts } from "./ui/field.ts"
import { formFor, type SaveWith } from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { textInputs } from "./ui/inputs/text.ts"
import type { AnyRenderer, Builtins, Inputs, Overrides, Registry } from "./ui/renderer.ts"
import { statusFor } from "./ui/status.ts"

export type { MessageKey, MessageParams, Messages, Trans, TransInput } from "./core/trans.ts"
export { Rejected } from "./ui/form.ts"
export { renderer } from "./ui/renderer.ts"
export type {
  Attrs,
  ControlAttributes,
  Field,
  InputMessage,
  Renderer,
  TextareaAttributes,
  Wrapper,
  WrapperField
} from "./ui/renderer.ts"

const componentsFor = <const Name extends string, T, E, A, R, Reg>(
  name: Name,
  schema: Schema.Codec<T, E>,
  registry: Reg & Inputs,
  options: Texts & { readonly save?: SaveWith<T, A, R> | undefined }
) => {
  const made = formFor(name, schema, options)
  return {
    Form: made.Form,
    Input: inputFor(name, made, registry),
    Errors: errorsFor(name, made),
    Status: statusFor(name, made)
  }
}

type Components<Name extends string, T, E, A, R, Reg> = ReturnType<typeof componentsFor<Name, T, E, A, R, Reg>>

/** With `save` the form saves by itself, and `Submitted` has the result. Without it, the decoded value. */
export interface Make<Reg> {
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options: { readonly i18nNamespace?: string; readonly save: SaveWith<T, A, R> }
  ): Components<Name, T, E, A, R, Reg>
  <const Name extends string, T, E>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: undefined }
  ): Components<Name, T, E, T, never, Reg>
}

/** Two overloads, so the registry the compiler sees is the one passed. */
export interface Init {
  (options?: { readonly trans?: TransInput; readonly inputs?: never }): { readonly make: Make<Builtins> }
  <const I extends Readonly<Record<string, AnyRenderer>>>(options: {
    readonly trans?: TransInput
    readonly inputs: I & Overrides<I>
  }): { readonly make: Make<Registry<I>> }
}

const makeWith = <Reg>(registry: Reg & Inputs, trans: TransInput | undefined): Make<Reg> =>
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> | undefined }
  ) => componentsFor(name, schema, registry, { trans, i18nNamespace: options?.i18nNamespace, save: options?.save })

export const init: Init = (
  { inputs, trans }: { readonly trans?: TransInput; readonly inputs?: Readonly<Record<string, AnyRenderer>> } = {}
) => ({ make: makeWith({ ...textInputs, ...inputs }, trans) })
