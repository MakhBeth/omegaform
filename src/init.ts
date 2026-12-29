import type { Schema } from "effect"
import type { Component } from "effect/ui"
import type { At, Path } from "./core/path.ts"
import type { Initial, RowsIn } from "./core/shape.ts"
import { mergeTrans, resolveTrans, type TransInput } from "./core/trans.ts"
import { autoGenFor } from "./ui/autogen.ts"
import type { Classes } from "./ui/classes.ts"
import { errorsFor, summaryWith, type SummaryView } from "./ui/errors.ts"
import {
  type FollowInitial,
  formFor,
  FormMessage,
  type FormOptions,
  type MergeEdits,
  type ProviderTexts,
  type SaveWith
} from "./ui/form.ts"
import { inputFor } from "./ui/input.ts"
import { builtins } from "./ui/inputs/index.ts"
import { type AnyTransFrom, isFrom, textsFrom, type TransFrom } from "./ui/trans-from.ts"
import type { AnyRenderer, Builtins, Inputs, Merge, Overrides, Wrapper } from "./ui/renderer.ts"
import { statusFor } from "./ui/status.ts"
import { wrapperWith } from "./ui/wrapper.ts"

export type { DateParts } from "./core/date.ts"
export { type Posted, type PostedEntries, read, type Read } from "./core/posted.ts"
export type { Choice, ChoiceOption, ChoiceTexts, FieldOption } from "./core/options.ts"
export type { MessageKey, MessageParams, Messages, Trans, TransInput } from "./core/trans.ts"
export type { Classes } from "./ui/classes.ts"
export type { Summary, SummaryView } from "./ui/errors.ts"
export { Rejected } from "./ui/form.ts"
export { Leaving, type LeavingParts } from "./ui/leaving.ts"
export { renderer } from "./ui/renderer.ts"
export type {
  AnyRenderer,
  Attrs,
  Builtins,
  ControlAttributes,
  Field,
  InputMessage,
  Merge,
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

/** What a base holds. Without a `wrapper` or `errors` of its own, `make` draws the default ones with its `classes`. */
interface Setup<Reg> {
  readonly registry: Reg & Inputs
  readonly classes: Classes
  readonly wrapper: Wrapper | undefined
  readonly errors: SummaryView | undefined
  readonly trans?: TransInput | undefined
  readonly provided?: ProviderTexts | undefined
}

const componentsFor = <const Name extends string, T, E, A, R, Reg>(
  name: Name,
  schema: Schema.Codec<T, E>,
  registry: Reg & Inputs,
  parts: Parts,
  options: FormOptions<T, E, A, R>
) => {
  const made = formFor(name, schema, options, parts.classes)
  const { Input, draw } = inputFor(name, made, registry, parts.wrapper, parts.classes)
  return {
    /** The schema given to `make`, for `OmegaForm.read`. */
    schema,
    /** As given to `make`, for `OmegaForm.read`. */
    omitUnfilledRows: options.omitUnfilledRows,
    /**
     * The form. Its `view` receives the parts to attach to your markup. `Input`, `AutoGen`, `Errors` and `Status` work
     * only inside it.
     *
     * `Submitted` has what `save` returned, or the decoded value in a form without `save`.
     *
     * @example
     * ```ts
     * SignupForm.Form(h, {
     *   key: user.id,
     *   props: { initial: { name: user.name } },
     *   onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
     *   view: ({ root, submit }) =>
     *     root(h.form).children(
     *       SignupForm.Input(h, "name"),
     *       SignupForm.Errors(h),
     *       submit(h.button).children("Sign up"),
     *       SignupForm.Status(h)
     *     )
     * })
     * ```
     */
    Form: made.Form,
    /**
     * The message that writes a field from another component, rendered in the `view` of `Form`. It counts as a user
     * edit: it updates visible errors and never shows new ones.
     *
     * In a list, build the path from `row.path`: it follows the row and does nothing once the row is removed. With
     * `people.0.city`, a slow lookup could write to another person's row. If the whole list is replaced in the
     * meantime, `row.path` points to the new row in the same position.
     *
     * @example
     * ```ts
     * update: ($) => $.send(AddressForm.Form, AddressForm.write("city", "Roma"))
     * ```
     */
    // `P extends Path<E>` would stop TypeScript on a 1000-field schema (TS2589).
    // With one field TypeScript infers nothing for `P`, and takes the default: the path of that field.
    write: <const P extends string = Path<E>>(path: P & Path<E>, value: Initial<At<E, P>>) =>
      FormMessage.ChangedField({ path, value }),
    /**
     * One field, with its label, hint, tip and error. The schema chooses the control; `kind` selects another control
     * for the same type.
     *
     * @example
     * ```ts
     * SignupForm.Input(h, "email")
     * SignupForm.Input(h, "notes", { kind: "textarea", hint: "Only we read them" })
     * TeamForm.Input(h, `${person.path}.name`) // in a row of `array("people")`
     * OwnerForm.Input(h, "pet._tag", { label: "Pet" }) // the choice of a union
     * ```
     */
    Input,
    /**
     * Every field of the schema, with sections, rows and unions. It doesn't include `Errors`, `Status` or the submit
     * button. A field it can't render, such as a record, is omitted with a console warning.
     *
     * A field excluded by `omit` or `pick` is still saved. If it is required and has no value in `initial`, no schema
     * default and no `Input` elsewhere, it blocks submission.
     *
     * @example
     * ```ts
     * SupplierForm.AutoGen(h, {
     *   omit: ["id"],
     *   labelMap: { "people.name": "Full name" },
     *   draw: { notes: (path) => SupplierForm.Input(h, path, { kind: "textarea" }) }
     * })
     * ```
     */
    AutoGen: autoGenFor(name, made, draw, parts.classes),
    /**
     * The error summary, with a link to each field rendered by `Input` or `AutoGen`. It receives focus after a failed
     * submission, unless focus moved elsewhere while the form was saving. Always render it right before the buttons,
     * even when there are no errors.
     *
     * @example
     * ```ts
     * SignupForm.Errors(h),
     * submit(h.button).children("Sign up")
     * ```
     */
    Errors: errorsFor(name, made, parts.errors, parts.classes),
    /**
     * Announces to screen readers when the form is saving or a row is removed. Always render it in forms with `save` or
     * rows. It doesn't announce a successful save: that is up to the page.
     *
     * @example
     * ```ts
     * submit(h.button).children("Sign up"),
     * SignupForm.Status(h)
     * ```
     */
    Status: statusFor(name, made, parts.classes)
  }
}

// An interface, so that the declarations of an app name it instead of the internal types inside it.
/** What `make` returns. */
export interface Components<Name extends string, T, E, A, R, Reg>
  extends ReturnType<typeof componentsFor<Name, T, E, A, R, Reg>> {}

type MakeOptions<E> = {
  /** Where `trans` looks for labels first: with `"signup"`, the label for `name` is `signup.fields.name`. */
  readonly i18nNamespace?: string
  /**
   * The lists saved without the rows nobody filled in: `"all"`, or their names, such as `["people.phones"]`. The
   * schema checks the empty rows of the others as any other row. While something else is wrong, the rows stay on the
   * page.
   */
  readonly omitUnfilledRows?: "all" | ReadonlyArray<RowsIn<E>>
}

/** `Needs` is what every form requires above it: the provider its texts come from, or nothing. */
export interface Make<Reg, Needs = never> {
  /**
   * Creates the components for a form that saves on its own. Call it once, outside any `view`.
   *
   * @example
   * ```ts
   * const SignupForm = OmegaForm.make("SignupForm", Signup, {
   *   save: (signup) => SaveSignup.make({ signup })
   * })
   * ```
   */
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options: MakeOptions<E> & {
      /**
       * Maps the decoded value to the command that saves it. The form stays busy until the command finishes, so always
       * finish it, even after a timeout, with either a value for `Submitted` or a `Rejected`.
       */
      readonly save: SaveWith<T, A, R>
      /**
       * With `true`, a form with nothing unsaved starts again when `initial` changes, for example when somebody else
       * has saved the same record. While something is unsaved or being saved, it keeps what people wrote, and takes the
       * newest `initial` after a reset. The same values in a new object change nothing.
       *
       * A server may write a value its own way, such as `19.95` for `19.9500`, and `initial` stays as it was. To show
       * that too, give a function: it gets what `save` succeeded with and the value sent, and returns the new
       * `initial`. Write it after `save`, or TypeScript doesn't know the type of the result yet.
       *
       * @example
       * ```ts
       * { save, followInitial: (profile) => profile }
       * ```
       */
      readonly followInitial?: FollowInitial<NoInfer<T>, NoInfer<E>, NoInfer<A>>
      /**
       * People can still change a field right after submitting. With a function in `followInitial`, this says what the
       * form holds then: it gets the values that were `sent`, the `current` ones and the new `initial`. Without it, the
       * form ignores the answer of that save.
       *
       * @example
       * ```ts
       * {
       *   save,
       *   followInitial: (profile) => profile,
       *   mergeEdits: ({ current, initial }) => ({ ...current, ...Struct.pick(initial, ["revision"]) })
       * }
       * ```
       */
      readonly mergeEdits?: MergeEdits<NoInfer<T>, NoInfer<E>>
    }
  ): Components<Name, T, E, A, R | Needs, Reg>
  /**
   * Creates the components for a form that only validates: `Submitted` receives the decoded value. Call it once,
   * outside any `view`. To save, pass `save`.
   *
   * @example
   * ```ts
   * const SearchForm = OmegaForm.make("SearchForm", Search)
   * ```
   */
  <const Name extends string, T, E>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: MakeOptions<E> & {
      readonly save?: undefined
      /** With `true`, a form with nothing unsaved starts again when `initial` changes. */
      readonly followInitial?: boolean
    }
  ): Components<Name, T, E, T, Needs, Reg>
}

type LookOptions = {
  /** Renders the markup around each control: label, hint, error and tip. */
  readonly wrapper?: Wrapper
  /** Renders the content of `Errors` when there are errors to fix. */
  readonly errors?: SummaryView
  /** CSS classes by part, such as `{ label: "font-medium" }`. A custom `wrapper` or `errors` doesn't get them. */
  readonly classes?: Classes
}

type BaseOptions = LookOptions & {
  /**
   * Translations: messages by key, or an i18n library function. Omitted keys stay as in the base, or in English. For a
   * language that changes while the page is open, pass `{ from, texts }`.
   */
  readonly trans?: TransInput
}

type FromOptions<P extends Component.Shared.Provider> = LookOptions & {
  /**
   * For an app in several languages: `from` is the provider that already shares the language, and `texts` turns what it
   * shares into messages. When it changes, so do labels and visible errors, and what people typed stays. A form
   * without the provider above it doesn't compile. The `trans` in the props of `Form` goes over it.
   *
   * Return dictionaries kept in constants: `texts` runs on every render.
   *
   * @example
   * ```ts
   * OmegaForm.init({ trans: { from: Settings, texts: ({ language }) => dictionaries[language] } })
   * ```
   */
  readonly trans: TransFrom<P>
}

type InputsOption<I> = {
  /**
   * Custom renderers by `kind`, alongside the built-in ones. Using a built-in name, such as `boolean`, overrides it in
   * every form.
   */
  readonly inputs: I & Overrides<I>
}

type NoInputs = { readonly inputs?: never }

/** The settings that forms share. It never changes: `extend` returns a new one. */
export interface Base<Reg, Needs = never> {
  readonly make: Make<Reg, Needs>
  readonly extend: Extend<Reg, Needs>
}

// Overloads, so the registry the compiler sees is the one passed. The ones with a provider only add it to `Needs`.
export interface Extend<Reg, Needs = never> {
  <const I extends Readonly<Record<string, AnyRenderer>>, P extends Component.Shared.Provider>(
    options: FromOptions<P> & InputsOption<I>
  ): Base<Merge<Reg, I>, Component.Shared.Of<P>>
  <P extends Component.Shared.Provider>(options: FromOptions<P> & NoInputs): Base<Reg, Component.Shared.Of<P>>
  /**
   * Creates another base from this one, for a group of forms that needs more. What is given later wins: key by key for
   * `trans`, `classes` and `inputs`, whole for `wrapper` and `errors`.
   *
   * @example
   * ```ts
   * export const form = OmegaForm.init({ trans: italian })
   * export const adminForm = form.extend({ classes: { label: "font-medium" } }) // still in Italian
   * ```
   */
  (options: BaseOptions & NoInputs): Base<Reg, Needs>
  /**
   * Creates another base from this one, with more custom inputs. What is given later wins: key by key for `trans`,
   * `classes` and `inputs`, whole for `wrapper` and `errors`.
   *
   * @example
   * ```ts
   * export const form = OmegaForm.init({ inputs: { rating } })
   * export const adminForm = form.extend({ inputs: { color } }) // has rating and color
   * ```
   */
  <const I extends Readonly<Record<string, AnyRenderer>>>(
    options: BaseOptions & InputsOption<I>
  ): Base<Merge<Reg, I>, Needs>
}

export interface Init {
  <const I extends Readonly<Record<string, AnyRenderer>>, P extends Component.Shared.Provider>(
    options: FromOptions<P> & InputsOption<I>
  ): Base<Merge<Builtins, I>, Component.Shared.Of<P>>
  <P extends Component.Shared.Provider>(options: FromOptions<P> & NoInputs): Base<Builtins, Component.Shared.Of<P>>
  /**
   * Creates the settings that an app's forms share, not a form: `make` creates each form from them. Call it once, in a
   * module that every form imports. A form that shares nothing needs only `OmegaForm.make`.
   *
   * @example
   * ```ts
   * // form.ts
   * export const form = OmegaForm.init({ trans: { "form.optional": "opzionale" } })
   *
   * // signup.ts
   * const SignupForm = form.make("SignupForm", Signup)
   * ```
   */
  (options?: BaseOptions & NoInputs): Base<Builtins>
  /**
   * Creates the settings that an app's forms share, with custom inputs. Call it once, in a module that every form
   * imports.
   *
   * @example
   * ```ts
   * export const form = OmegaForm.init({ inputs: { rating } })
   *
   * const ReviewForm = form.make("ReviewForm", Review)
   * ReviewForm.Input(h, "score", { kind: "rating" })
   * ```
   */
  <const I extends Readonly<Record<string, AnyRenderer>>>(
    options: BaseOptions & InputsOption<I>
  ): Base<Merge<Builtins, I>>
}

const makeWith = <Reg>({
  classes,
  errors = summaryWith(classes),
  provided,
  registry,
  trans,
  wrapper = wrapperWith(classes)
}: Setup<Reg>): Make<Reg> =>
  <const Name extends string, T, E, A, R>(
    name: Name,
    schema: Schema.Codec<T, E>,
    options?: MakeOptions<E> & {
      readonly save?: SaveWith<T, A, R> | undefined
      readonly followInitial?: FollowInitial<T, E, A>
      readonly mergeEdits?: MergeEdits<T, E> | undefined
    }
  ) =>
    componentsFor(name, schema, registry, { wrapper, errors, classes }, {
      trans,
      provided,
      i18nNamespace: options?.i18nNamespace,
      save: options?.save,
      followInitial: options?.followInitial,
      mergeEdits: options?.mergeEdits,
      omitUnfilledRows: options?.omitUnfilledRows
    })

type AnyOptions = LookOptions & {
  readonly inputs?: Readonly<Record<string, AnyRenderer>>
  readonly trans?: TransInput | AnyTransFrom
}

/** Fixed messages go over those of a provider. A provider goes over the fixed ones, and replaces the one before. */
const textsOver = <Reg>({ provided, trans: before }: Setup<Reg>, trans: AnyOptions["trans"]) =>
  isFrom(trans)
    ? { trans: undefined, provided: textsFrom(trans, mergeTrans(resolveTrans(before), provided?.under)) }
    : { trans: mergeTrans(resolveTrans(trans), resolveTrans(before)), provided }

// Each option is read by name: a spread would lose the methods of a class instance.
const over = <Reg>(
  setup: Setup<Reg>,
  { classes, errors = setup.errors, inputs, trans, wrapper = setup.wrapper }: AnyOptions
) => ({
  ...textsOver(setup, trans),
  wrapper,
  errors,
  registry: { ...setup.registry, ...inputs },
  classes: { ...setup.classes, ...classes }
})

const baseWith = <Reg>(setup: Setup<Reg>): Base<Reg> => ({
  make: makeWith(setup),
  extend: (options: AnyOptions) => baseWith(over(setup, options))
})

const defaults: Setup<Builtins> = { registry: builtins, classes: {}, wrapper: undefined, errors: undefined }

// Marked, so a bundler drops it from an app that only uses `init`.
export const make: Make<Builtins> = /* @__PURE__ */ makeWith(defaults)

export const init: Init = (options: AnyOptions = {}) => baseWith(over(defaults, options))
