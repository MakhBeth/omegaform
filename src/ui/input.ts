import { Schema } from "effect"
import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { DateParts, isPendingDate, isPendingTime, pendingDate, pendingTime } from "../core/date.ts"
import { isPendingNumber, pendingNumber } from "../core/draft.ts"
import { type FieldMeta, isLeaf } from "../core/meta.ts"
import { limitsOf } from "../core/number.ts"
import { type FieldOption, optionsFor, textsFor } from "../core/options.ts"
import { type Path, segments } from "../core/path.ts"
import { indexPath } from "../core/state.ts"
import type { Classes } from "./classes.ts"
import { controlAttrs, guides, isLocked, RowsToAdd, withAttrs } from "./field.ts"
import { FormMessage, type Made, Report } from "./form.ts"
import { detect } from "./inputs/index.ts"
import { NumericProps } from "./inputs/number.ts"
import { ChoiceTextsProps, OptionProps } from "./options.ts"
import {
  type AnyOptions,
  type AnyRenderer,
  type AttributesOf,
  type ChoiceOptions,
  type ControlAttributes,
  InputMessage,
  type Inputs,
  type NumberOptions,
  type NumberOptionsAt,
  type Renderer,
  type Usable,
  type Wrapper
} from "./renderer.ts"

const Extra = Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))

// Shared, so that the fields without options, on every edit, compare the same objects.
const noOptions: ReadonlyArray<FieldOption> = []
const noTexts = textsFor("", undefined)
const englishDate: DateParts = { day: "Day", month: "Month", year: "Year" }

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

/** `attrs` are extra attributes for the control. `undefined` removes one. */
export interface Untyped extends InputOptions {
  readonly kind?: undefined
  readonly attrs?: ControlAttributes
}

export interface Typed<T> extends InputOptions {
  /** The renderer to use: a built-in one, such as `"textarea"`, or one passed to `init` or `extend`. */
  readonly kind: T
  readonly attrs?: AttributesOf<T>
}

export const inputFor = <const Name extends string, T, E, A, R, Reg>(
  name: Name,
  { Form, readField }: Made<Name, T, E, A, R>,
  registry: Reg & Inputs,
  wrapper: Wrapper,
  classes: Classes
) => {
  const warned = new Set<string>()
  const registered = (kind: string): AnyRenderer => {
    const found = registry[kind]
    if (found !== undefined) return found
    if (!warned.has(kind)) {
      warned.add(kind)
      console.warn(`OmegaForm ${name}: no renderer for the kind "${kind}", drawing a text input`)
    }
    return registry.unknown
  }
  // SAFETY: the compiler matched the renderer with the path, and `Field` says the draft may hold another type.
  const rendererFor = (kind: string) => registered(kind) as Renderer<unknown>

  // Every edit renders every reader of the form: the field gets plain props, so only a changed one draws again.
  const Control = Html.component({
    name: `${name}Control`,
    props: Schema.Struct({
      path: Schema.String,
      /** The path given to `Input`, which may name a row by its key: where messages go. */
      target: Schema.String,
      kind: Schema.String,
      id: Schema.String,
      errorId: Schema.String,
      hintId: Schema.String,
      tipId: Schema.String,
      value: Schema.Unknown,
      start: Schema.Finite,
      label: Schema.String,
      required: Schema.Boolean,
      optional: Schema.UndefinedOr(Schema.String),
      hint: Schema.UndefinedOr(Schema.String),
      tip: Schema.UndefinedOr(Schema.String),
      errors: Schema.Array(Schema.String),
      saving: Schema.Boolean,
      guides: Schema.Boolean,
      attrs: Schema.UndefinedOr(Extra),
      meta: Schema.UndefinedOr(Schema.declare((_): _ is FieldMeta => true)),
      numeric: Schema.UndefinedOr(NumericProps),
      options: Schema.Array(OptionProps),
      texts: ChoiceTextsProps,
      dateLabels: DateParts
    }),
    model: Schema.Null,
    message: InputMessage
  }).make({
    init: () => null,
    update: {
      Changed: ($, { value }) => $.send(Form, FormMessage.ChangedField({ path: $.props.target, value, typed: true })),
      Cleared: ($) => $.send(Form, FormMessage.ChangedField({ path: $.props.target, value: undefined, typed: true })),
      Left: ($) => $.props.guides ? $.send(Form, FormMessage.LeftField({ path: $.props.target })) : $.model
    },
    view: (h) => {
      const { attrs: extra, guides: _, optional, target: __, value: held, ...field } = h.props
      const { errorId, errors, hint, hintId, id, label, path, required, saving, tip, tipId } = field
      const labelId = h.id("label")
      const own = controlAttrs(
        { invalid: errors.length > 0, required, hint: hint !== undefined, tip: tip !== undefined },
        { id, errorId, hintId, tipId },
        path
      )
      const attrs = withAttrs({ ...own, disabled: saving ? "" : undefined }, extra ?? {})
      const pending = (field.meta?.type === "number" && isPendingNumber(held)) || isPendingTime(held) ? held : undefined
      const pendingParts = isPendingDate(held) ? held.parts : undefined
      // SAFETY: only a renderer of numbers can call it, and `unknown` is not one to the compiler.
      const unfinished = ((text: string) => InputMessage.Changed({ value: pendingNumber(text) })) as never
      // SAFETY: only a renderer of text can call it, as above.
      const unfinishedDate = ((parts: DateParts) => InputMessage.Changed({ value: pendingDate(parts) })) as never
      // SAFETY: as above.
      const unfinishedTime = ((text: string) => InputMessage.Changed({ value: pendingTime(text) })) as never
      return rendererFor(field.kind).render(h, {
        ...field,
        labelId,
        value: pending === undefined && pendingParts === undefined ? held : undefined,
        pendingText: pending?.text,
        pendingNumber: unfinished,
        pendingTime: unfinishedTime,
        pendingParts,
        pendingDate: unfinishedDate,
        change: (value) => InputMessage.Changed({ value }),
        clear: () => InputMessage.Cleared(),
        blur: () => InputMessage.Left(),
        control: (builder) => builder.attrs(attrs),
        attrs,
        classes,
        wrap: (control, { labelBeside = false } = {}) => {
          const drawn = wrapper(
            h,
            {
              id,
              labelId,
              label,
              labelBeside,
              optional: labelBeside ? undefined : optional,
              hint,
              hintId,
              tip,
              tipId,
              error: errors[0],
              errorId
            },
            // Without a key, a hint that takes the place of the error draws the control again, without the focus.
            labelBeside ? control : h.div.key("control").children(control)
          )
          // What the browser's own post doesn't say, and `read` has to know.
          const marks: ReadonlyArray<readonly [mark: string, value: string]> = [
            // An unticked box sends nothing, as one that isn't on the page.
            ...(field.meta?.type === "boolean" && !isLocked(attrs) ? [["box", ""] as const] : []),
            // `9pm` is a time here, and any text elsewhere.
            ...(field.kind === "time" && !isLocked(attrs) ? [["time", ""] as const] : []),
            // The fields sent are those of the branch on the page, also when people chose another one.
            ...(segments(path).at(-1) === "_tag" && !isLocked(attrs)
              ? [["drawn", field.options.find(({ value }) => value === held)?.key ?? ""] as const]
              : []),
            // The schema may say it is plain text. Also when it is disabled: its initial value doesn't go back either.
            ...(field.kind === "password" || attrs.type?.toLowerCase() === "password" ? [["secret", ""] as const] : [])
          ]
          const hidden = marks.map(([mark, value]) =>
            h.input.key(`mark-${mark}`).attrs({ type: "hidden", name: `${path}.${mark}`, value })
          )
          if (marks.length === 0) return drawn
          return View.isElementBuilder(drawn) ? View.withContent(drawn, hidden) : h.div.children(drawn, hidden)
        }
      })
    }
  })

  const Input = Html.component({
    name: `${name}Input`,
    props: Schema.Struct({
      path: Schema.String,
      kind: Schema.optional(Schema.String),
      label: Schema.optional(Schema.String),
      rowsToAdd: Schema.optional(RowsToAdd),
      required: Schema.optional(Schema.Boolean),
      validateOnBlur: Schema.optional(Schema.Boolean),
      hint: Schema.optional(Schema.String),
      tip: Schema.optional(Schema.String),
      attrs: Schema.optional(Extra),
      min: Schema.optional(Schema.Finite),
      max: Schema.optional(Schema.Finite),
      step: Schema.optional(Schema.Finite),
      options: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.Unknown, label: Schema.String })))
    }),
    model: Schema.Null,
    message: Schema.Never,
    reads: {
      form: {
        provider: Form,
        report: (_model, { label, path, rowsToAdd = "none" }, id) =>
          Report.Field({ path, label, rowsToAdd, id: id("control") })
      }
    }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { attrs, hint, kind, max, min, options: given, path: target, step, tip, ...rest } = h.props
      const { validateOnBlur, ...overrides } = rest
      const { form } = h.reads
      const path = indexPath(form.state.rowKeys, target)
      // Its row is gone, and so will the field be on the next render.
      if (path === undefined) return View.text("")
      const field = readField(form, path, overrides)
      const { label } = field
      const numeric = field.node?.type === "number"
        ? {
            ...limitsOf(field.node, { min, max, step }),
            integer: field.node.integer,
            decimalSeparator: form.trans?.("form.decimal_separator") ?? ".",
            increase: form.trans?.("form.increase", { label }) ?? `Increase ${label}`,
            decrease: form.trans?.("form.decrease", { label }) ?? `Decrease ${label}`
          }
        : undefined
      const options = optionsFor(field.node, given, field.value, form.trans)
      const drawnAs = kind ?? detect(field.node)
      const dateLabels = drawnAs === "date"
        ? {
            day: form.trans?.("form.day") ?? englishDate.day,
            month: form.trans?.("form.month") ?? englishDate.month,
            year: form.trans?.("form.year") ?? englishDate.year
          }
        : englishDate
      return Control(h, {
        props: {
          path,
          target,
          kind: drawnAs,
          id: h.id("control"),
          errorId: h.id("error"),
          hintId: h.id("hint"),
          tipId: h.id("tip"),
          value: field.value,
          start: form.startAt(path),
          label,
          required: field.required,
          optional: field.required ? undefined : form.trans?.("form.optional") ?? "optional",
          hint,
          tip,
          errors: field.errors,
          saving: form.saving,
          guides: guides(path, validateOnBlur),
          attrs,
          meta: isLeaf(field.node) ? field.node : undefined,
          numeric,
          options: options ?? noOptions,
          texts: options === undefined ? noTexts : textsFor(label, form.trans),
          dateLabels
        }
      })
    }
  })

  type Options = (Untyped | Typed<string>) & NumberOptions & { readonly options?: AnyOptions }

  type DrawOptions = Omit<Options, "label"> & {
    readonly label?: string | undefined
    readonly rowsToAdd?: RowsToAdd
  }

  const draw = <M>(h: Html.H<M>, path: string, { attrs, ...options }: DrawOptions = {}) =>
    // Copied because an interface such as `AriaAttributes` isn't assignable to a record.
    Input(h, { key: path, props: { ...options, path, attrs: attrs && { ...attrs } } })

  // Two overloads, so a `kind` the compiler checked is always there at runtime.
  // The one without `kind` is last: TypeScript reports the last one, and most calls pass no `kind`.
  function typedInput<
    M,
    const P extends Path<E>,
    const T extends keyof Reg & string,
    const O extends AnyOptions = never
  >(
    h: Html.H<M>,
    path: P & Usable<E, P, Reg, T, O[number]["value"]>,
    options: Typed<T> & NumberOptionsAt<E, P> & ChoiceOptions<O>
  ): ReturnType<typeof draw<M>>
  function typedInput<M, const P extends Path<E>, const O extends AnyOptions = never>(
    h: Html.H<M>,
    path: P & Usable<E, P, Reg, never, O[number]["value"]>,
    options?: Untyped & NumberOptionsAt<E, P> & ChoiceOptions<O>
  ): ReturnType<typeof draw<M>>
  function typedInput<M>(h: Html.H<M>, path: string, options?: Options) {
    return draw(h, path, options)
  }
  return { Input: typedInput, draw }
}
