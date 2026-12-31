/** What the inputs take and give. Only types. */
import type { DateTime } from "effect"
import type * as Pipeable from "effect/Pipeable"
import type { Component, View as UiView } from "effect/ui"
import type { Choice } from "../core/options.ts"
import type { At, Path } from "../core/path.ts"
import type {
  AnyOptions,
  Builtins,
  ChoiceOptions,
  ControlAttributes,
  NumberOptions,
  NumberOptionsAt,
  Renderer,
  TextareaAttributes,
  Usable
} from "../ui/renderer.ts"
import type { Fields } from "./types.ts"

export interface InputOptions {
  /** Defaults to a translation, the schema `title`, or the field name, so `firstName` becomes "First name". */
  readonly label?: string
  /** Only marks the field: the schema decides what is valid. */
  readonly required?: boolean
  /** Use only for a field that drives another part of the page, such as a filter. Other fields wait until submit. */
  readonly validateOnBlur?: boolean
  /** What people need to know before they fill in the field, such as "At least 14 characters". */
  readonly hint?: string
  /** Advice they can ignore, such as "Three random words are easy to remember". */
  readonly tip?: string
}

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

interface Edits<in out V> {
  /** Only in the types: which values it edits. */
  readonly "~Edits"?: (value: V) => V
}

/** An input that knows its form. */
export interface Bound<Name extends string, E, V, O, T = unknown, Out = never>
  extends HasDefaults<Defaults<O>>, Pipeable.Pipeable
{
  <const P extends Path<E>>(path: P & Editable<E, P, V> & Unless<T, P, Out>, options?: O): Drawn<Name>
}

/** A control that edits a `V`, for any form. It leaves an `Out` to an input of its own. */
export interface Input<V, O = Options, Out = never> extends HasDefaults<Defaults<O>>, Edits<V> {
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
export interface ChoiceInput<O = Options, V = Choice> extends HasDefaults<Defaults<O>>, Edits<V> {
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

/** The paths of `P` with a value that some input can edit. */
type Drawable<E, P extends string, O = never> = Usable<E, P, Builtins, never, O>

/** An `AnyInput` that knows its form. */
export interface BoundAny<Name extends string, E> extends HasDefaults<Defaults<Options>>, Pipeable.Pipeable {
  <const P extends Path<E>, const C extends AnyOptions = never>(
    path: P & Drawable<E, P, C[number]["value"]>,
    options?: Options & NumberOptionsAt<E, P> & ChoiceOptions<C>
  ): Drawn<Name>
}

/** An input for every value that one control can edit. */
export interface AnyInput extends HasDefaults<Defaults<Options>> {
  <Name extends string, E>(form: Fields<Name, E>, defaults?: Defaults<Options>): BoundAny<Name, E>
  <const P extends string, const C extends AnyOptions = never>(
    path: P,
    options?: Options & ChoiceOptions<C>
  ): <Name extends string, E>(
    form: Fields<Name, E> & (P extends Path<E>
      ? [Drawable<E, P, C[number]["value"]>] extends [never] ? { readonly "~WrongValueAt": P } : unknown
      : { readonly "~NoSuchField": P })
  ) => Drawn<Name>
  <Name extends string, E, const P extends Path<E>, const C extends AnyOptions = never>(
    form: Fields<Name, E>,
    path: P & Drawable<E, P, C[number]["value"]>,
    options?: Options & NumberOptionsAt<E, P> & ChoiceOptions<C>
  ): Drawn<Name>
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

export interface WithDefaults {
  <I>(self: I, defaults: DefaultsOf<I>): I & Pipeable.Pipeable
  <const D extends AnyDefaults>(defaults: D): <I>(self: I & Accepts<I, D>) => I & Pipeable.Pipeable
}

/** Text. A date has an input of its own. */
export type TextInput = Input<string, Options, Days>
export type TextareaInput = Input<string, Options<TextareaAttributes>, Days>
export type NumberInput = Input<number, Options & NumberOptions>
/** An input that offers several options at once. */
export type ManyInput = ChoiceInput<Options, ReadonlyArray<Choice>>
