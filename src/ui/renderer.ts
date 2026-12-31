import type { Attrs } from "../form/attrs.ts"
import { type Redacted, Schema } from "effect"
import { UiSchema, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { DateParts } from "../core/date.ts"
import type { FieldMeta } from "../core/meta.ts"
import type { Limits } from "../core/number.ts"
import type { Choice, ChoiceOption, ChoiceTexts, ChoiceValue, FieldOption } from "../core/options.ts"
import type { At, Each, Path } from "../core/path.ts"
import type { Same } from "../core/shape.ts"
import type { Classes } from "../form/classes.ts"

export const InputMessage = UiSchema.TaggedEnum({
  Changed: { value: Schema.Unknown },
  Cleared: {},
  Left: {}
})
export type InputMessage = typeof InputMessage.Type
export type Drawn = View.Content<InputMessage>

type InputType =
  | "text"
  | "email"
  | "password"
  | "tel"
  | "url"
  | "search"
  | "color"
  | "number"
  | "range"
  | "date"
  | "time"
  | "datetime-local"
  | "month"
  | "week"
  | "checkbox"
  | "radio"
  | "file"
  | "hidden"

/** Written in lowercase. No `maxlength`, `pattern` or the like: the schema validates. */
export type ControlAttributes = Html.AriaAttributes & {
  readonly [data: `data-${string}`]: string | undefined
  readonly class?: string | undefined
  readonly style?: string | undefined
  readonly title?: string | undefined
  readonly lang?: string | undefined
  readonly dir?: "ltr" | "rtl" | "auto" | undefined
  readonly tabindex?: string | undefined
  readonly autofocus?: "" | undefined
  readonly readonly?: "" | undefined
  readonly placeholder?: string | undefined
  readonly list?: string | undefined
  readonly size?: string | undefined
  /** `bday` is missing from the types of the DOM. */
  readonly autocomplete?: AutoFill | "bday" | undefined
  readonly inputmode?: "none" | "text" | "decimal" | "numeric" | "tel" | "search" | "email" | "url" | undefined
  readonly enterkeyhint?: "enter" | "done" | "go" | "next" | "previous" | "search" | "send" | undefined
  readonly autocapitalize?: "off" | "none" | "on" | "sentences" | "words" | "characters" | undefined
  readonly autocorrect?: "on" | "off" | undefined
  readonly spellcheck?: "true" | "false" | undefined
  // Set by OmegaForm or the renderer, and overridden here.
  readonly type?: InputType | undefined
  readonly form?: string | undefined
  readonly required?: "" | undefined
  readonly disabled?: "" | undefined
} & { readonly id?: never; readonly name?: never; readonly value?: never }

export type TextareaAttributes = ControlAttributes & {
  readonly rows?: string | undefined
  readonly cols?: string | undefined
  readonly wrap?: "soft" | "hard" | "off" | undefined
}

export type AttributesOf<T> = [T] extends ["textarea"] ? TextareaAttributes : ControlAttributes

/**
 * In a number input, these guide the keyboard and the buttons. People can still type any number: only a schema check
 * rejects it. A `range` slider can't go past them.
 */
export interface NumberOptions {
  /** A limit that doesn't apply is left out or `undefined`, not `Infinity`. */
  readonly min?: number | undefined
  readonly max?: number | undefined
  /** What an arrow key or a button adds: 1 unless given. */
  readonly step?: number | undefined
}

export interface Numeric extends Limits {
  readonly integer: boolean
  readonly decimalSeparator: string
  /** The names of the two buttons, such as "Increase Quantity". */
  readonly increase: string
  readonly decrease: string
}

/** What a renderer gets: the state of the field, and the messages that change it. */
export interface Field<V> {
  readonly path: string
  readonly kind: string
  readonly id: string
  /** The wrapper's label: names a control that isn't labelable, such as a group, through `aria-labelledby`. */
  readonly labelId: string
  /** For a renderer that draws its own hint, error and tip: `control` points `aria-describedby` at them. */
  readonly hintId: string
  readonly tipId: string
  readonly errorId: string
  readonly label: string
  readonly required: boolean
  readonly hint: string | undefined
  readonly tip: string | undefined
  readonly errors: ReadonlyArray<string>
  readonly meta: FieldMeta | undefined
  readonly saving: boolean
  /** The server refused a save, and the form waits for its `lockedUntil`. */
  readonly locked: boolean
  /** As the draft holds it: data from outside the form may not match `V`. */
  readonly value: V | null | undefined
  /**
   * Changes when the field starts again: after a reset, or from a new `initial` or the answer of a save with
   * `followInitial`. A control that keeps the text as it was typed, such as `1.50` for `1.5`, drops it then, also when
   * the value is the same.
   */
  readonly start: number
  readonly change: (value: V) => InputMessage
  readonly clear: () => InputMessage
  /** `false` when the field holds the very value that `clear` would write. */
  readonly canClear: boolean
  /** Text that isn't a number or a time yet, such as `-` or `9:`. `value` is `undefined` meanwhile. */
  readonly pendingText: string | undefined
  readonly pendingNumber: [V] extends [number] ? (text: string) => InputMessage : never
  readonly pendingTime: [V] extends [string] ? (text: string) => InputMessage : never
  /** What was typed of a date that isn't one yet. `value` is `undefined` meanwhile. */
  readonly pendingParts: DateParts | undefined
  readonly pendingDate: [V] extends [string] ? (parts: DateParts) => InputMessage : never
  /** The names of the three inputs of a date. On the other kinds they are in English. */
  readonly dateLabels: DateParts
  /** On a number field only. */
  readonly numeric: Numeric | undefined
  /** Passed to `Input` or read from the schema, with any value the draft holds that isn't among them. */
  readonly options: ReadonlyArray<FieldOption>
  /** For a field with options: on the others they don't name it. */
  readonly texts: ChoiceTexts
  /**
   * The message to send when focus leaves the control. A control that never sends it makes `validateOnBlur` do nothing.
   */
  readonly blur: () => InputMessage
  /** Applies the id, ARIA attributes and disabled state to the focusable element. */
  readonly control: <R>(builder: { readonly attrs: (attributes: Attrs) => R }) => R
  /** What `control` applies, for a control inside a component: passed as a prop, applied to its focusable element. */
  readonly attrs: Attrs
  /** The ones given to `init` and `extend`. */
  readonly classes: Classes
  /**
   * Adds the label, hint, error and tip. With `labelBeside`, give the control a key so it doesn't lose focus when a
   * hint or error appears.
   */
  readonly wrap: (control: Drawn, options?: { readonly labelBeside?: boolean }) => Drawn
}

export interface Renderer<V> {
  readonly render: (h: Html.H<InputMessage>, field: Field<V>) => Drawn
}

/**
 * Defines a custom control that edits a `V`: the encoded value of the field, or the value inside a `Redacted`. Register
 * it under a name in the `inputs` of `init`, then select it with `kind`.
 *
 * @example
 * ```ts
 * const code = OmegaForm.renderer<string>((h, f) =>
 *   f.wrap(
 *     f.control(h.input)
 *       .value(f.value ?? "")
 *       .on("input", ({ value }) => f.change(value))
 *       .on("blur", f.blur())
 *   )
 * )
 *
 * const form = OmegaForm.init({ inputs: { code } })
 * ```
 */
export const renderer = <V>(render: Renderer<V>["render"]): Renderer<V> => ({ render })

export type Builtins = Readonly<
  & Record<
    "string" | "email" | "password" | "textarea" | "tel" | "url" | "search" | "color" | "unknown",
    Renderer<string>
  >
  & Record<"date" | "time", Renderer<string>>
  & Record<"number" | "range", Renderer<number>>
  & Record<"boolean", Renderer<boolean>>
  & Record<"select" | "radio" | "autocomplete", Renderer<Choice>>
  & Record<"checkboxes" | "multiple" | "autocompletemultiple", Renderer<ReadonlyArray<Choice>>>
>

/** Any renderer: a field typed `never` takes every `Field<V>`. */
export interface AnyRenderer {
  readonly render: (h: Html.H<InputMessage>, field: never) => Drawn
}

/** The registry at runtime. */
export type Inputs = Readonly<Record<string, AnyRenderer> & Record<keyof Builtins, AnyRenderer>>

type KeysOf<I> = I extends unknown ? keyof I : never

/**
 * `Reg` with `I` over it. In a union of registries, a custom name that only some of them have leaves `Reg`: at runtime
 * it may be either one. A built-in stays, because `Overrides` keeps its value.
 */
export type Merge<Reg, I> = Omit<Reg, keyof I | Exclude<KeysOf<I>, keyof Builtins>> & I
type ValueAt<I, K> = I extends unknown ? K extends keyof I ? I[K] : never : never

// `any` would pass as the built-in, so it asks for `never`.
type Override<R, B> = [R] extends [Renderer<infer W>] ? unknown extends W ? never : B : B

/** An override keeps the value of the built-in it replaces, in every registry of a union. */
export type Overrides<I> =
  & { readonly [K in keyof I & keyof Builtins]: Override<I[K], Builtins[K]> }
  & { readonly [K in KeysOf<I> & keyof Builtins]?: Override<ValueAt<I, K>, Builtins[K]> }

/** The text of a secret, which is what a control edits. */
type Editable<V> = V extends Redacted.Redacted<infer A> ? A : V

type Item<V> = V extends ReadonlyArray<infer I> ? I : V

// `string`, `number`, `bigint` and template literals have no list to choose from.
type Closed<V> = [V] extends [never] ? false
  : true extends (
    V extends string | number ? {} extends Record<V, 1> ? true : false
      : V extends bigint ? bigint extends V ? true : false
      : V extends boolean ? false
      : true
  ) ? false
  : true

// `O` is what the options passed hold, `never` without options: then only a closed list has something to choose.
type Offers<V, O> = [O] extends [never] ? Closed<V>
  : [V] extends [ChoiceValue] ? [O] extends [V] ? true : false
  : false

type FitsKind<V, W, O> = Same<W, Choice> extends true ? Offers<V, O>
  : Same<W, ReadonlyArray<Choice>> extends true ? V extends ReadonlyArray<infer I> ? Offers<I, O> : false
  : [O] extends [never] ? Same<V, W>
  : false

type FitsText<V, O> = [O] extends [never] ? Same<V, string> extends true ? true : Same<V, number> : false

type FitsClosed<V, O> = Closed<Item<V>> extends true ? Offers<Item<V>, O> : false

// Leaves and lists of leaves only: the draft of a struct may lack its fields.
// A tuple has a length of its own, which choosing from a list doesn't keep.
type IsLeaf<V> = V extends ReadonlyArray<unknown> ? number extends V["length"] ? IsItem<Item<V>> : false : IsItem<V>
type IsItem<V> = [V] extends [ChoiceValue] ? true : [Path<V, 1>] extends [never] ? true : false

type Fits<V, Reg, T, O> = false extends IsLeaf<V> ? false
  : IsLeaf<V> extends true
  ? [T] extends [never] ? FitsText<V, O> extends true ? true : FitsClosed<V, O>
  : T extends keyof Reg ? Reg[T] extends Renderer<infer W> ? FitsKind<V, W, O> : false
  : false
  : false

// Asking for `any` before opening a `Redacted` keeps TypeScript from trying every path of a 1000-field schema (TS2589).
type Takes<A, Reg, T, O> = 0 extends 1 & A ? false : Fits<Editable<A>, Reg, T, O>

type InBranch<B, Reg, T, O> = B extends [infer V]
  ? [NonNullable<V>] extends [never] ? false : Takes<NonNullable<V>, Reg, T, O>
  : never

/**
 * The paths of `P` that the renderer of `T` can edit, in at least one branch of a union with a `_tag`, or the one
 * the schema asks for when `T` is `never`. `O` is checked here too: an option that read `At<E, P>` by itself would
 * stop TypeScript on a 1000-field schema (TS2589).
 */
export type Usable<E, P extends string, Reg, T, O = never> = P extends unknown
  ? Takes<NonNullable<At<E, P>>, Reg, T, O> extends true ? P
  : true extends InBranch<Each<E, P>, Reg, T, O> ? P
  : never
  : never

export type AnyOptions = ReadonlyArray<ChoiceOption<ChoiceValue>>

// The whole array is inferred: from its values alone, 1 next to "1" would not compile.
export type ChoiceOptions<O extends AnyOptions> = {
  /** What people choose from. Without them, the values the schema lists. */
  readonly options?: O
} & ([O] extends [never] ? unknown : { readonly options: O })

type NoNumberOptions = { readonly [K in keyof NumberOptions]?: never }

// Through `Usable`: reading `At<E, P>` here stops TypeScript on a 1000-field schema (TS2589).
export type NumberOptionsAt<E, P extends string> = [P] extends [Usable<E, P, Builtins, "number">] ? NumberOptions
  : NoNumberOptions

/** Set `labelId`, `hintId`, `tipId` and `errorId` on their respective elements: the control references them. */
export interface WrapperField {
  /** The control's id, for the label's `for` attribute. */
  readonly id: string
  readonly labelId: string
  readonly label: string
  /** On a checkbox: people expect its label after it, on the same line. */
  readonly labelBeside: boolean
  /** The translated "optional", or `undefined` on a required field and on a checkbox. */
  readonly optional: string | undefined
  readonly hint: string | undefined
  readonly hintId: string
  readonly tip: string | undefined
  readonly tipId: string
  readonly error: string | undefined
  readonly errorId: string
}

/**
 * Renders the markup around a control. `control` can go anywhere, as long as it stays under the same parent: moving it
 * to a different one loses focus.
 *
 * @example
 * ```ts
 * const wrapper: OmegaForm.Wrapper = (h, f, control) => {
 *   const label = h.label.attrs({ id: f.labelId, for: f.id })
 *     .children(f.label, f.optional === undefined ? null : ` (${f.optional})`)
 *   return h.div(
 *     f.labelBeside ? null : label,
 *     f.hint === undefined ? null : h.p.attr("id", f.hintId).children(f.hint),
 *     control,
 *     f.labelBeside ? label : null,
 *     f.error === undefined ? null : h.p.attr("id", f.errorId).children(f.error),
 *     f.tip === undefined ? null : h.p.attr("id", f.tipId).children(f.tip)
 *   )
 * }
 * ```
 */
export type Wrapper = (h: Html.H<InputMessage>, field: WrapperField, control: Drawn) => Drawn
