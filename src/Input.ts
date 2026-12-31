/**
 * The inputs of a form. A page loads only the ones it names.
 *
 * Every input can be called in three ways, so that nobody has to repeat the form:
 *
 * **Example** (One input, three ways)
 *
 * ```ts
 * Input.text(form, "name", { hint: "As on your passport" })
 *
 * // For one form: the one in the view, or `SupplierForm` itself, next to it at the top of the module.
 * const text = Input.text(SupplierForm, { validateOnBlur: true })
 * text("name")
 *
 * // For every form with a text at `email`.
 * const email = Input.text("email", { label: "E-mail" })
 * email(form)
 * ```
 */
import { type DateTime, Predicate } from "effect"
import * as Pipeable from "effect/Pipeable"
import type { Component, View as UiView } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Choice } from "./core/options.ts"
import type { At, Path } from "./core/path.ts"
import type { Fields } from "./Form.ts"
import { drawFrom, type InputOptions } from "./ui/input.ts"
import { numberInput } from "./ui/inputs/number.ts"
import { selectInput } from "./ui/inputs/select.ts"
import { emailInput, stringInput, textareaInput } from "./ui/inputs/text.ts"
import type {
  AnyOptions,
  AnyRenderer,
  ChoiceOptions,
  ControlAttributes,
  NumberOptions,
  Renderer,
  TextareaAttributes,
  Usable
} from "./ui/renderer.ts"

export type { ControlAttributes, NumberOptions, TextareaAttributes } from "./ui/renderer.ts"

/** What an input draws: it needs its form above it. */
export type Drawn<Name extends string> = UiView.Content<never, Component.Shared<Name>>

/** What every input takes, besides the options of its own. */
export interface Options<Attributes = ControlAttributes> extends InputOptions {
  readonly attrs?: Attributes
}

/** `Options` for many fields. A label belongs to one. */
export type Defaults<O> = Omit<O, "label">

/** The paths of `P` with a value this input can edit. */
type Editable<E, P extends string, V, O = never> = Usable<E, P, { readonly own: Renderer<V> }, "own", O>

type IsAny<T> = 0 extends 1 & T ? true : false

/** `P`, unless the schema makes an `Out` of the value there. */
type Unless<T, P extends string, Out> = [Out] extends [never] ? P
  : IsAny<At<T, P>> extends true ? P
  : [Extract<At<T, P>, Out>] extends [never] ? P
  : { readonly "~HasItsOwnInput": "A date isn't plain text. Use Input.date" }

/** What a schema writes as text, while people don't write it as they like. */
type Days = Date | DateTime.DateTime

/** Takes only a form with such a field at `P`. Otherwise the error says which path it is about. */
type With<E, P extends string, V, O = never, T = unknown, Out = never> = P extends Path<E>
  ? [Editable<E, P, V, O>] extends [never] ? { readonly "~WrongValueAt": P }
  : Unless<T, P, Out> extends string ? unknown : Unless<T, P, Out>
  : { readonly "~NoSuchField": P }

interface HasDefaults<in D> {
  /** Only in the types: what `withDefaults` can give. */
  readonly "~Defaults"?: (defaults: D) => void
}

/** An input that knows its form. */
export interface Bound<Name extends string, E, V, O, T = unknown, Out = never>
  extends HasDefaults<Defaults<O>>, Pipeable.Pipeable
{
  <const P extends Path<E>>(path: P & Editable<E, P, V> & Unless<T, P, Out>, options?: O): Drawn<Name>
}

/** A control that edits a `V`, for any form. It leaves an `Out` to an input of its own. */
export interface Input<V, O = Options, Out = never> extends HasDefaults<Defaults<O>> {
  <Name extends string, E, T>(form: Fields<Name, E, T>, defaults?: Defaults<O>): Bound<Name, E, V, O, T, Out>
  <const P extends string>(
    path: P,
    options?: O
  ): <Name extends string, E, T>(form: Fields<Name, E, T> & With<E, P, V, never, T, Out>) => Drawn<Name>
  <Name extends string, E, T, const P extends Path<E>>(
    form: Fields<Name, E, T>,
    path: P & Editable<E, P, V> & Unless<T, P, Out>,
    options?: O
  ): Drawn<Name>
}

/** A `Bound` with options to choose from. */
export interface BoundChoice<Name extends string, E, O, V = Choice>
  extends HasDefaults<Defaults<O>>, Pipeable.Pipeable
{
  <const P extends Path<E>, const C extends AnyOptions = never>(
    path: P & Editable<E, P, V, C[number]["value"]>,
    options?: O & ChoiceOptions<C>
  ): Drawn<Name>
}

/** An input that offers options: the ones given, or the ones the schema lists. */
export interface ChoiceInput<O = Options, V = Choice> extends HasDefaults<Defaults<O>> {
  <Name extends string, E>(form: Fields<Name, E>, defaults?: Defaults<O>): BoundChoice<Name, E, O, V>
  <const P extends string, const C extends AnyOptions = never>(
    path: P,
    options?: O & ChoiceOptions<C>
  ): <Name extends string, E>(form: Fields<Name, E> & With<E, P, V, C[number]["value"]>) => Drawn<Name>
  <Name extends string, E, const P extends Path<E>, const C extends AnyOptions = never>(
    form: Fields<Name, E>,
    path: P & Editable<E, P, V, C[number]["value"]>,
    options?: O & ChoiceOptions<C>
  ): Drawn<Name>
}

type Given = Options & NumberOptions

/** Every input as it runs. The interfaces above say what comes at each place, and what comes back. */
interface Runs {
  (...args: ReadonlyArray<never>): Drawn<string> | Runs
}

const over = (defaults: Given | undefined, given: Given | undefined): Given => ({
  ...defaults,
  ...given,
  attrs: { ...defaults?.attrs, ...given?.attrs }
})

const pipeable = (call: Runs) => Object.assign(call, Pipeable.Prototype)

interface Kind {
  readonly kind: string
  readonly registry: Readonly<Record<string, AnyRenderer>>
}

const kindOf = (kind: string, renderer: AnyRenderer): Kind => ({ kind, registry: { [kind]: renderer } })

/** Tells the three calls apart: only a path is a string. The types name the form, and the page finds it. */
const call = ({ kind, registry }: Kind, args: ReadonlyArray<unknown>): never => {
  const drawOne = drawFrom<string>(registry)
  // SAFETY: the elements are the ones of any view, and an input sends the page no message of its own.
  const draw = (path: string, options?: Given): Drawn<string> =>
    drawOne(Html.tags as never, path, { ...options, kind })
  // SAFETY: the overloads of `Input` say what comes at each place.
  const [first, second, third] = args as ReadonlyArray<never>
  const drawn = Predicate.isString(first)
    ? () => draw(first, second)
    : Predicate.isString(second)
      ? draw(second, third)
      : pipeable((path: string, options?: Given) => draw(path, over(second, options)))
  // SAFETY: and they say what comes back.
  return drawn as never
}

const textKind = kindOf("string", stringInput)
const emailKind = kindOf("email", emailInput)
const textareaKind = kindOf("textarea", textareaInput)
const numberKind = kindOf("number", numberInput)
const selectKind = kindOf("select", selectInput)

// Functions of their own, each with a mark: a bundler then leaves out a call nobody uses, also in the code of an app.

/** @category inputs */
/* @__NO_SIDE_EFFECTS__ */
export const text: Input<string, Options, Days> = (...args: ReadonlyArray<unknown>) => call(textKind, args)

/** @category inputs */
/* @__NO_SIDE_EFFECTS__ */
export const email: Input<string, Options, Days> = (...args: ReadonlyArray<unknown>) => call(emailKind, args)

/** @category inputs */
/* @__NO_SIDE_EFFECTS__ */
export const textarea: Input<string, Options<TextareaAttributes>, Days> = (...args: ReadonlyArray<unknown>) =>
  call(textareaKind, args)

/** @category inputs */
/* @__NO_SIDE_EFFECTS__ */
export const number: Input<number, Options & NumberOptions> = (...args: ReadonlyArray<unknown>) =>
  call(numberKind, args)

/** @category inputs */
/* @__NO_SIDE_EFFECTS__ */
export const select: ChoiceInput = (...args: ReadonlyArray<unknown>) => call(selectKind, args)

/**
 * An input of your own, which edits a `V`: the encoded value of the field.
 *
 * **Example** (Text in capitals)
 *
 * ```ts
 * const code = Input.make<string>((h, field) =>
 *   field.wrap(
 *     field.control(h.input)
 *       .value(field.value ?? "")
 *       .on("input", ({ value }) => field.change(value.toUpperCase()))
 *       .on("blur", field.blur())
 *   )
 * )
 *
 * code(form, "voucher")
 * ```
 *
 * @category constructors
 */
/* @__NO_SIDE_EFFECTS__ */
export function make<V>(render: Renderer<V>["render"]): Input<V> {
  const kind = kindOf("own", { render })
  return (...args: ReadonlyArray<unknown>) => call(kind, args)
}

/** What can be given to at least one input. */
type AnyDefaults = Defaults<Options<TextareaAttributes> & NumberOptions>

/**
 * What `withDefaults` can give to `I`. In `withDefaults(text(form), { … })` TypeScript looks at the defaults once
 * before it knows the input, as `unknown`, and then again with the input: only the second look can be strict.
 */
type DefaultsOf<I> = unknown extends I ? AnyDefaults : I extends HasDefaults<infer D> ? D : never

/** Takes only an input with these options. */
type Accepts<I, D> = [Exclude<keyof D, keyof DefaultsOf<I>>] extends [never]
  ? [D] extends [DefaultsOf<I>] ? unknown : { readonly "~WrongDefaults": D }
  : { readonly "~NoSuchOption": Exclude<keyof D, keyof DefaultsOf<I>> }

interface WithDefaults {
  <I>(self: I, defaults: DefaultsOf<I>): I & Pipeable.Pipeable
  <const D extends AnyDefaults>(defaults: D): <I>(self: I & Accepts<I, D>) => I & Pipeable.Pipeable
}

/**
 * The same input with other defaults, for any form or for one. The given input stays as it is. What comes later wins:
 * the call, then the last defaults, then the ones before. `attrs` merge one by one.
 *
 * **Example** (More from one input)
 *
 * ```ts
 * const text = Input.text(SupplierForm, { validateOnBlur: true })
 * const requiredText = Input.withDefaults(text, { required: true })
 * ```
 *
 * @category combinators
 */
/* @__NO_SIDE_EFFECTS__ */
export const withDefaults: WithDefaults = (...args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types say that the input comes first when there are two.
  const given = args as readonly [Runs, Given] | readonly [Given]
  const input = given.length === 2 ? extended(given[0], given[1]) : (self: Runs) => extended(self, given[0])
  // SAFETY: an extended input takes what the given one takes, and gives the same.
  return input as never
}

const extended = (self: Runs, defaults: Given) =>
  pipeable((...args) => {
    // The options come last: after a path, after a form, or after both.
    const at = Predicate.isString(args[1]) ? 2 : 1
    // SAFETY: the types of the input say that its options are at this place.
    return self(...args.slice(0, at), over(defaults, args[at]) as never)
  })
