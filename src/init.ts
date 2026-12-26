import type { Schema } from "effect"
import type { At, Path } from "./core/path.ts"
import type { Initial } from "./core/shape.ts"
import type { TransInput } from "./core/trans.ts"
import { autoGenFor } from "./ui/autogen.ts"
import type { Classes } from "./ui/classes.ts"
import { errorsFor, summaryWith, type SummaryView } from "./ui/errors.ts"
import type { Texts } from "./ui/field.ts"
import { formFor, FormMessage, type SaveWith } from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { builtins } from "./ui/inputs/index.ts"
import type { AnyRenderer, Builtins, Inputs, Overrides, Registry, Wrapper } from "./ui/renderer.ts"
import { statusFor } from "./ui/status.ts"
import { wrapperWith } from "./ui/wrapper.ts"

export type { DateParts } from "./core/date.ts"
export type { Choice, ChoiceOption, ChoiceTexts, FieldOption } from "./core/options.ts"
export type { MessageKey, MessageParams, Messages, Trans, TransInput } from "./core/trans.ts"
export type { Classes } from "./ui/classes.ts"
export type { Summary, SummaryView } from "./ui/errors.ts"
export { Rejected } from "./ui/form.ts"
export { renderer } from "./ui/renderer.ts"
export type {
  Attrs,
  ControlAttributes,
  Field,
  InputMessage,
  Numeric,
  NumberOptions,
  Renderer,
  TextareaAttributes,
  Wrapper,
  WrapperField
} from "./ui/renderer.ts"

interface Parts {
  readonly wrapper: Wrapper
  readonly errors: SummaryView
  readonly classes: Classes
}

const componentsFor = <const Name extends string, T, E, A, R, Reg>(
  name: Name,
  schema: Schema.Codec<T, E>,
  registry: Reg & Inputs,
  parts: Parts,
  options: Texts & { readonly save?: SaveWith<T, A, R> | undefined }
) => {
  const made = formFor(name, schema, options, parts.classes)
  const { Input, draw } = inputFor(name, made, registry, parts.wrapper, parts.classes)
  return {
    Form: made.Form,
    /** Writes a field from a component drawn in the `view` of `Form`: `$.send(Form, write("city", "Roma"))`. */
    // `P extends Path<E>` would stop TypeScript on a 1000-field schema (TS2589).
    write: <const P extends string>(path: P & Path<E>, value: Initial<At<E, P>>) =>
      FormMessage.ChangedField({ path, value }),
    Input,
    AutoGen: autoGenFor(name, made, draw, parts.classes),
    Errors: errorsFor(name, made, parts.errors, parts.classes),
    Status: statusFor(name, made, parts.classes)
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
  (options?: {
    readonly trans?: TransInput
    readonly wrapper?: Wrapper
    readonly errors?: SummaryView
    readonly classes?: Classes
    readonly inputs?: never
  }): { readonly make: Make<Builtins> }
  <const I extends Readonly<Record<string, AnyRenderer>>>(options: {
    readonly trans?: TransInput
    readonly wrapper?: Wrapper
    readonly errors?: SummaryView
    readonly classes?: Classes
    readonly inputs: I & Overrides<I>
  }): { readonly make: Make<Registry<I>> }
}

const makeWith = <Reg>(registry: Reg & Inputs, parts: Parts, trans: TransInput | undefined): Make<Reg> =>
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> | undefined }
  ) =>
    componentsFor(name, schema, registry, parts, {
      trans,
      i18nNamespace: options?.i18nNamespace,
      save: options?.save
    })

export const init: Init = (
  { classes = {}, errors = summaryWith(classes), inputs, trans, wrapper = wrapperWith(classes) }: Partial<Parts> & {
    readonly trans?: TransInput
    readonly inputs?: Readonly<Record<string, AnyRenderer>>
  } = {}
) => ({ make: makeWith({ ...builtins, ...inputs }, { wrapper, errors, classes }, trans) })
