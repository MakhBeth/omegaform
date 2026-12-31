/** `OmegaForm`: every module at once, for an app whose forms may use all of it. */
import type { Schema } from "effect"
import type { Component, View } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { At, Path } from "./core/path.ts"
import type { Initial, RowsIn } from "./core/shape.ts"
import { mergeTrans, resolveTrans, type TransInput } from "./core/trans.ts"
import { kitsFor } from "./form/any.ts"
import { type AutoGenOptions, fieldsOf } from "./form/autogen.ts"
import { withoutUnfilledRows } from "./form/blank.ts"
import type { Classes } from "./form/classes.ts"
import { everything } from "./form/english.ts"
import { errors } from "./form/errors.ts"
import * as Field from "./form/field.ts"
import { withFollowInitial } from "./form/follow.ts"
import * as Form from "./form/form.ts"
import { callWith, type Options as InputGiven } from "./form/input.ts"
import type { InputOptions } from "./form/input-types.ts"
import { make as messagesOf, type Messages as Texts, nested, orElse } from "./form/dictionary.ts"
import { fromProps, fromShared } from "./form/language.ts"
import { withMessages } from "./form/messages.ts"
import { withClasses, withWrapper } from "./form/look.ts"
import { type PostedEntries, type Read, read as readPosted, withPosts } from "./form/posted.ts"
import { leavingFirst } from "./form/press.ts"
import { withQuestion } from "./form/question.ts"
import { clear, reset } from "./form/reset.ts"
import * as Rows from "./form/rows.ts"
import { withSave } from "./form/save.ts"
import { withSecrets } from "./form/secrets.ts"
import { status } from "./form/status.ts"
import type { SummaryView } from "./form/summary.ts"
import type { Fields, FollowInitial, FormParts, FormProps, Key, SaveWith } from "./form/types.ts"
import { withUnions } from "./form/unions.ts"
import { isValid } from "./form/valid.ts"
import { writing } from "./form/write.ts"
import type {
  AnyOptions as AnyChoices,
  AnyRenderer,
  AttributesOf,
  Builtins,
  ChoiceOptions,
  ControlAttributes,
  Merge,
  NumberOptionsAt,
  Overrides,
  Usable,
  Wrapper
} from "./ui/renderer.ts"
import { type AnyTransFrom, isFrom, type TransFrom } from "./ui/trans-from.ts"

export type { DateParts } from "./core/date.ts"
export type { Posted, PostedEntries, Read } from "./form/posted.ts"
export type { Choice, ChoiceOption, ChoiceTexts, FieldOption } from "./core/options.ts"
export type { MessageKey, MessageParams, Messages, Trans, TransInput } from "./core/trans.ts"
export type { Classes } from "./form/classes.ts"
export type { Summary, SummaryView } from "./form/summary.ts"
export { Rejected } from "./form/rejected.ts"
export { Leaving, type LeavingParts } from "./form/leaving.ts"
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

/** `attrs` are extra attributes for the control. `undefined` removes one. */
interface Untyped extends InputOptions {
  readonly kind?: undefined
  readonly attrs?: ControlAttributes
}

interface Typed<T> extends InputOptions {
  /** The renderer to use: a built-in one, such as `"textarea"`, or one passed to `init` or `extend`. */
  readonly kind: T
  readonly attrs?: AttributesOf<T>
}

/** What a base holds. Without a `wrapper` or `errors` of its own, `make` draws the default ones with its `classes`. */
interface Setup {
  /** The app's own. The built-in ones are always there. */
  readonly registry: Readonly<Record<string, AnyRenderer>>
  readonly classes: Classes
  readonly wrapper: Wrapper | undefined
  readonly errors: SummaryView | undefined
  readonly trans?: TransInput | undefined
  /** From a provider of the app, over the fixed ones before it. */
  readonly provided?: { readonly messages: Texts; readonly fixed: Texts } | undefined
}

type InForm<Name extends string> = Component.Shared<Name>

/** A form that `make` gives: a component for your view. */
type FormOf<Name extends string, T, E, A, R> =
  & Component.Headless<
    FormProps<E>,
    { readonly _tag: "Submitted"; readonly value: A },
    FormParts<T, E> & Fields<Name, E>,
    R,
    Component.Shared.Receives<Key<Name>>,
    Component.Shared<Name>,
    Component.Shared.Value<Key<Name>>,
    Component.Shared.Report<Key<Name>>
  >
  & Fields<Name, E>

interface Input<Name extends string, E, Reg> {
  <M, const P extends Path<E>, const T extends keyof Reg & string, const O extends AnyChoices = never>(
    h: Html.H<M>,
    path: P & Usable<E, P, Reg, T, O[number]["value"]>,
    options: Typed<T> & NumberOptionsAt<E, P> & ChoiceOptions<O>
  ): View.Node<M, InForm<Name>>
  <M, const P extends Path<E>, const O extends AnyChoices = never>(
    h: Html.H<M>,
    path: P & Usable<E, P, Reg, never, O[number]["value"]>,
    options?: Untyped & NumberOptionsAt<E, P> & ChoiceOptions<O>
  ): View.Node<M, InForm<Name>>
}

// An interface, so that the declarations of an app name it instead of the internal types inside it.
/** What `make` returns. */
export interface Components<Name extends string, T, E, A, R, Reg> {
  /** The schema given to `make`, for `OmegaForm.read`. */
  readonly schema: Schema.Codec<T, E>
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
  readonly Form: FormOf<Name, T, E, A, R>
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
  readonly write: <const P extends string = Path<E>>(path: P & Path<E>, value: Initial<At<E, P>>) => Form.Message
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
  readonly Input: Input<Name, E, Reg>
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
  readonly AutoGen: <M, D = never>(
    h: Html.H<M>,
    options?: AutoGenOptions<E, M, D | InForm<Name>>
  ) => View.Node<M, D | InForm<Name>>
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
  readonly Errors: <M>(h: Html.H<M>) => View.Node<M, InForm<Name>>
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
  readonly Status: <M>(h: Html.H<M>) => View.Node<M, InForm<Name>>
}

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
       * has saved the same record. While something is unsaved, all of the form waits, also the fields nobody
       * touched: it takes the newest `initial` only after a save, a reset or undoing the edit. So a new revision number
       * never stands under an old text. The same values in a new object change nothing.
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

interface Options<T, E, A, R> extends MakeOptions<E> {
  readonly save?: SaveWith<T, A, R> | undefined
  readonly followInitial?: FollowInitial<T, E, A>
}

/** The view gets what a page of the modules names by itself. */
const withParts = (form: Form.Form): Form.Form =>
  // SAFETY: only what the view gets changes, and the types of `make` have it.
  Object.assign((h: never, drawing: { readonly view: (parts: {}) => never }) =>
    // SAFETY: the drawing is the page's, with a view that asks for no more.
    form(h, {
      ...drawing,
      view: (inside: never) =>
        drawing.view({
          // SAFETY: the parts are an object.
          ...inside as {},
          reset: reset(inside),
          clear: clear(inside),
          // Asked only by a page that reads it: it checks the values.
          get isValid() {
            return isValid(inside)
          },
          field: Field.make(inside),
          // SAFETY: without a path it is the union at the root.
          tag: (path?: never) => Field.tag(inside, path as never),
          array: Rows.make(inside)
        })
    } as never), form) as never

const makeWith = <Reg>({ classes, errors: view, provided, registry, trans, wrapper }: Setup): Make<Reg> => {
  const kits = kitsFor(registry)
  const fields = fieldsOf(kits(undefined)!)
  const fixed = messagesOf(trans ?? {})
  const own = provided === undefined ? fixed : orElse(fixed, provided.messages)
  const messages = orElse(fromProps, orElse(own, everything))
  const make = <T, E, A, R>(
    name: string,
    schema: Schema.Codec<T, E>,
    { followInitial = false, i18nNamespace, omitUnfilledRows, save }: Options<T, E, A, R> = {}
  ) => {
    // SAFETY: the types of `make` say what the form needs above it.
    let form: Form.Form = withMessages(
      Form.make(name, schema),
      i18nNamespace === undefined ? messages : nested(messages, i18nNamespace)
    ) as never
    form = withUnions(withQuestion(withSecrets(form)))
    if (omitUnfilledRows !== undefined) form = withoutUnfilledRows(form, omitUnfilledRows)
    // SAFETY: the types of `make` say that it takes what the schema makes.
    form = save === undefined ? Form.fromSpec(leavingFirst(form.form)) : withSave(form, save as never)
    form = withPosts(form)
    if (followInitial !== false) {
      // SAFETY: the types of `make` say what it takes.
      form = withFollowInitial(form, followInitial === true ? undefined : followInitial as never)
    }
    form = withClasses(form, classes)
    if (wrapper !== undefined) form = withWrapper(form, wrapper)
    const warned = new Set<string>()
    const kitOf = (kind: string | undefined) => {
      const kit = kits(kind)
      if (kit !== undefined) return kit
      if (!warned.has(String(kind))) {
        warned.add(String(kind))
        console.warn(`OmegaForm ${name}: no renderer for the kind "${kind}", drawing a text input`)
      }
      return kits("unknown")!
    }
    // SAFETY: the interfaces above have the types of this form.
    const typed = form as never
    return {
      schema,
      Form: withParts(form),
      write: writing,
      Input: (_: {}, path: string, { kind, ...options }: InputGiven & { readonly kind?: string } = {}) =>
        callWith(kitOf(kind), [form, path, options]),
      AutoGen: (_: {}, options?: never) => fields(typed, options),
      Errors: () => errors(typed, { view }),
      Status: () => status(typed)
    }
  }
  // SAFETY: the interfaces above say what the forms, inputs and parts of the modules take and give.
  return make as never
}

type AnyOptions = LookOptions & {
  readonly inputs?: Readonly<Record<string, AnyRenderer>>
  readonly trans?: TransInput | AnyTransFrom
}

/** The texts of a provider, and those fixed before it. */
const providedBy = (
  { from, texts }: AnyTransFrom,
  before: TransInput | undefined,
  provided: Setup["provided"]
) => {
  // SAFETY: `init` checked that `texts` takes what `from` shares, and adds `from` to what a form requires.
  const own: Texts = fromShared(from as never, (shared: never) => {
    const given = texts(shared)
    return given && messagesOf(given)
  }) as never
  const under = messagesOf(before ?? {})
  const fixed = provided === undefined ? under : orElse(under, provided.fixed)
  return { messages: orElse(own, fixed), fixed }
}

/** Fixed messages go over those of a provider. A provider goes over the fixed ones, and replaces the one before. */
const textsOver = ({ provided, trans: before }: Setup, trans: AnyOptions["trans"]) =>
  isFrom(trans)
    ? { trans: undefined, provided: providedBy(trans, before, provided) }
    : { trans: mergeTrans(resolveTrans(trans), resolveTrans(before)), provided }

// Each option is read by name: a spread would lose the methods of a class instance.
const over = (
  setup: Setup,
  { classes, errors = setup.errors, inputs, trans, wrapper = setup.wrapper }: AnyOptions
) => ({
  ...textsOver(setup, trans),
  wrapper,
  errors,
  registry: { ...setup.registry, ...inputs },
  classes: { ...setup.classes, ...classes }
})

const baseWith = <Reg>(setup: Setup): Base<Reg> => ({
  make: makeWith(setup),
  extend: (options: AnyOptions) => baseWith(over(setup, options))
})

const defaults: Setup = { registry: {}, classes: {}, wrapper: undefined, errors: undefined }

// Marked, so a bundler drops it from an app that only uses `init`.
export const make: Make<Builtins> = /* @__PURE__ */ makeWith(defaults)

export const init: Init = (options: AnyOptions = {}) => baseWith(over(defaults, options))

interface Drawn<T, E> {
  readonly schema: Schema.Codec<T, E>
  readonly Form: {}
}

/**
 * Reads what the browser posts when it submits a form by itself, before the page's code has loaded or without
 * JavaScript. It checks the values as a submit on the page does.
 *
 * `state` draws the form again, with what people typed and the errors: pass it to `Form` as `from`. In it these are
 * empty: a file, a `Schema.Redacted`, a `Schema.RedactedFromValue`, and what people typed in a password input.
 *
 * Anyone can post any field of the schema, also one the page doesn't draw. Names outside the schema are ignored.
 *
 * @example
 * ```ts
 * const posted = OmegaForm.read(ContactForm, await request.formData())
 * if (posted.ok) {
 *   // Save `posted.value`, then redirect with a 303.
 * } else {
 *   // Draw the page again, with `props: { from: posted.state }` on `ContactForm.Form`.
 * }
 * ```
 */
export const read = <T, E>(
  { Form }: Drawn<T, E>,
  data: PostedEntries,
  options?: {
    /** The `initial` the page was drawn with. A field the page doesn't draw keeps its value from here. */
    readonly initial?: Initial<E> | undefined
  }
): Read<T> =>
  // SAFETY: `Form` is the one `make` made of the schema.
  readPosted(Form as never, data, options as never)
