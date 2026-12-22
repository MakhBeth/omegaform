import { type Redacted, Schema } from "effect"
import { UiSchema, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { FieldMeta } from "../core/meta.ts"
import type { Limits } from "../core/number.ts"
import type { At, Path } from "../core/path.ts"
import type { Same } from "../core/shape.ts"

export const InputMessage = UiSchema.TaggedEnum({
  Changed: { value: Schema.Unknown },
  Cleared: {},
  Left: {}
})
export type InputMessage = typeof InputMessage.Type
export type Drawn = View.Content<InputMessage>
export type Attrs = Readonly<Record<string, string | undefined>>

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
  readonly autocomplete?: AutoFill | undefined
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

export interface NumberOptions {
  /** A limit that doesn't apply is left out or `undefined`, not `Infinity`. */
  readonly min?: number | undefined
  readonly max?: number | undefined
  /** What an arrow key or a button adds: 1 unless given. */
  readonly step?: number | undefined
  /** What Page Up and Page Down add: ten steps unless given. Unused by a `range`: the browser decides. */
  readonly largeStep?: number | undefined
}

export interface Numeric extends Limits {
  readonly integer: boolean
  readonly negative: boolean
  readonly decimalSeparator: string
  readonly increase: string
  readonly decrease: string
}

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
  /** As the draft holds it: data from outside the form may not match `V`. */
  readonly value: V | null | undefined
  readonly change: (value: V) => InputMessage
  readonly clear: () => InputMessage
  /** Text that isn't a number yet, such as `-`. `value` is `undefined` meanwhile. */
  readonly pendingText: string | undefined
  readonly pendingNumber: [V] extends [number] ? (text: string) => InputMessage : never
  /** On a number field only. */
  readonly numeric: Numeric | undefined
  /** A control that never sends it makes `validateOnBlur` do nothing. */
  readonly blur: () => InputMessage
  readonly control: <R>(builder: { readonly attrs: (attributes: Attrs) => R }) => R
  /** What `control` applies, for a control inside a component: passed as a prop, applied to its focusable element. */
  readonly attrs: Attrs
  readonly wrap: (control: Drawn) => Drawn
}

export interface Renderer<V> {
  readonly render: (h: Html.H<InputMessage>, field: Field<V>) => Drawn
}

export const renderer = <V>(render: Renderer<V>["render"]): Renderer<V> => ({ render })

export type Builtins = Readonly<
  & Record<
    "string" | "email" | "password" | "textarea" | "tel" | "url" | "search" | "color" | "unknown",
    Renderer<string>
  >
  & Record<"number" | "range", Renderer<number>>
>

/** Any renderer: a field typed `never` takes every `Field<V>`. */
export interface AnyRenderer {
  readonly render: (h: Html.H<InputMessage>, field: never) => Drawn
}

/** The registry at runtime. */
export type Inputs = Readonly<Record<string, AnyRenderer> & Record<keyof Builtins, AnyRenderer>>

export type Registry<I> = Omit<Builtins, keyof I> & I

type KeysOf<I> = I extends unknown ? keyof I : never
type ValueAt<I, K> = I extends unknown ? K extends keyof I ? I[K] : never : never

// `any` would pass as the built-in, so it asks for `never`.
type Override<R, B> = [R] extends [Renderer<infer W>] ? unknown extends W ? never : B : B

/** An override keeps the value of the built-in it replaces, in every registry of a union. */
export type Overrides<I> =
  & { readonly [K in keyof I & keyof Builtins]: Override<I[K], Builtins[K]> }
  & { readonly [K in KeysOf<I> & keyof Builtins]?: Override<ValueAt<I, K>, Builtins[K]> }

/** The text of a secret, which is what a control edits. */
type Editable<V> = V extends Redacted.Redacted<infer A> ? A : V

// Leaves only: the draft of a struct may lack its fields.
type Fits<V, Reg, T> = [Path<V, 1>] extends [never]
  ? [T] extends [never] ? Same<V, string> extends true ? true : Same<V, number>
  : T extends keyof Reg ? Reg[T] extends Renderer<infer W> ? Same<V, W> : false
  : false
  : false

// Asking for `any` before opening a `Redacted` keeps TypeScript from trying every path of a 1000-field schema (TS2589).
type Takes<A, Reg, T> = 0 extends 1 & A ? false : Fits<Editable<A>, Reg, T>

/** The paths of `P` that the renderer of `T` can edit, or a text input when `T` is `never`. */
export type Usable<E, P extends string, Reg, T> = P extends unknown
  ? Takes<NonNullable<At<E, P>>, Reg, T> extends true ? P : never
  : never

type NoNumberOptions = { readonly [K in keyof NumberOptions]?: never }

// Through `Usable`: reading `At<E, P>` here stops TypeScript on a 1000-field schema (TS2589).
export type NumberOptionsAt<E, P extends string> = [Usable<E, P, Builtins, "number">] extends [never] ? NoNumberOptions
  : NumberOptions

export interface WrapperField {
  readonly id: string
  readonly labelId: string
  readonly label: string
  /** The translated "optional", or `undefined` on a required field. */
  readonly optional: string | undefined
  readonly hint: string | undefined
  readonly hintId: string
  readonly tip: string | undefined
  readonly tipId: string
  readonly error: string | undefined
  readonly errorId: string
}

/** `control` can stand anywhere, but always under the same parent: moving it to another one loses the focus. */
export type Wrapper = (h: Html.H<InputMessage>, field: WrapperField, control: Drawn) => Drawn
