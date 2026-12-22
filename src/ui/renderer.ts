import { Schema } from "effect"
import { UiSchema, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { FieldMeta } from "../core/meta.ts"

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

export type AttributesOf<T> = T extends "text" ? TextareaAttributes : ControlAttributes

export interface Field<V> {
  readonly path: string
  readonly type: string
  readonly id: string
  /** The wrapper's label: names a control that isn't labelable, such as a group, through `aria-labelledby`. */
  readonly labelId: string
  /** For a renderer that draws its own hint and error: `control` points `aria-describedby` at them. */
  readonly hintId: string
  readonly errorId: string
  readonly label: string
  readonly required: boolean
  readonly hint: string | undefined
  readonly errors: ReadonlyArray<string>
  readonly meta: FieldMeta | undefined
  readonly saving: boolean
  /** As the draft holds it: data from outside the form may not match `V`. */
  readonly value: V | null | undefined
  readonly change: (value: V) => InputMessage
  readonly clear: () => InputMessage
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

export interface WrapperField {
  readonly id: string
  readonly labelId: string
  readonly label: string
  /** The translated "optional", or `undefined` on a required field. */
  readonly optional: string | undefined
  readonly hint: string | undefined
  readonly hintId: string
  readonly error: string | undefined
  readonly errorId: string
}

/** Give `control` a keyed parent or a fixed position, or it loses the focus when the hint or error comes and goes. */
export type Wrapper = (h: Html.H<InputMessage>, field: WrapperField, control: Drawn) => Drawn
