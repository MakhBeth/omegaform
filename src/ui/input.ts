import { Schema } from "effect"
import { type Component, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { DateParts, isPendingDate, isPendingTime, pendingDate, pendingTime } from "../core/date.ts"
import { emptiesToText, isPendingNumber, pendingNumber } from "../core/draft.ts"
import { type FieldMeta, isLeaf } from "../core/meta.ts"
import { limitsOf } from "../core/number.ts"
import { type FieldOption, listed, optionsFor, textsFor } from "../core/options.ts"
import { type Path, segments } from "../core/path.ts"
import { indexPath } from "../core/state.ts"
import { controlAttrs, guides, isLocked, type Look, RowsToAdd, withAttrs } from "./field.ts"
import { FormMessage, keyOf, Report } from "./form.ts"
import { detect } from "./inputs/detect.ts"
import { ChoiceTextsProps, NumericProps, OptionProps } from "./options.ts"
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
  type Usable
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

type Registry = Readonly<Record<string, AnyRenderer>>

/** A value that is made once and only ever compared by reference. */
const ById = <T>() => Schema.declare((_): _ is T => true)

const FormKey = keyOf<"OmegaForm">()

const Control = Html.component({
  name: "OmegaFormControl",
  props: Schema.Struct({
    path: Schema.String,
    /** The path given to `Input`, which may name a row by its key: where messages go. */
    target: Schema.String,
    kind: Schema.String,
    renderer: ById<Renderer<unknown>>(),
    look: ById<Look>(),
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
    Changed: ($, { value }) => $.send(FormKey, FormMessage.ChangedField({ path: $.props.target, value, typed: true })),
    Cleared: ($) => $.send(FormKey, FormMessage.ChangedField({ path: $.props.target, value: undefined, typed: true })),
    Left: ($) => $.props.guides ? $.send(FormKey, FormMessage.LeftField({ path: $.props.target })) : $.model
  },
  view: (h) => {
    const { attrs: extra, guides: _, look, optional, renderer, target: __, value: held, ...field } = h.props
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
    return renderer.render(h, {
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
      canClear: held !== "" || field.meta === undefined || !emptiesToText(field.meta),
      blur: () => InputMessage.Left(),
      control: (builder) => builder.attrs(attrs),
      attrs,
      classes: look.classes,
      wrap: (control, { labelBeside = false } = {}) => {
        const drawn = look.wrapper(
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
  name: "OmegaFormInput",
  props: Schema.Struct({
    path: Schema.String,
    registry: ById<Registry>(),
    /** Without it, the schema chooses. */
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
      provider: FormKey,
      report: (_model, { label, path, rowsToAdd = "none" }, id) =>
        Report.Field({ path, label, rowsToAdd, id: id("control") })
    }
  }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { attrs, hint, kind, max, min, options: given, path: target, registry, step, tip, ...rest } = h.props
    const { validateOnBlur, ...overrides } = rest
    const { form } = h.reads
    const path = indexPath(form.state.rowKeys, target)
    // Its row is gone, and so will the field be on the next render.
    if (path === undefined) return View.text("")
    const field = form.readField(form, path, overrides)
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
    const options = optionsFor(listed(field.node), given, field.value, form.trans)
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
        // SAFETY: the types let a renderer take only the fields whose values it edits.
        renderer: (registry[drawnAs] ?? registry["unknown"]) as Renderer<unknown>,
        look: form.look,
        id: h.id("control"),
        errorId: h.id("error"),
        hintId: h.id("hint"),
        tipId: h.id("tip"),
        value: field.value,
        start: form.start,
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

/** One input, drawn by the renderer of `kind`, or by the one the schema asks for. */
export const drawFrom = <Name extends string>(registry: Registry) =>
  <M>(h: Html.H<M>, path: string, { attrs, ...options }: DrawOptions = {}): View.Node<M, Component.Shared<Name>> =>
    // SAFETY: the types tell the forms apart by name, and all of them share themselves under one key.
    Input(h, { key: path, props: { ...options, registry, path, attrs: attrs && { ...attrs } } }) as never

type Options = (Untyped | Typed<string>) & NumberOptions & { readonly options?: AnyOptions }

type DrawOptions = Omit<Options, "label"> & {
  readonly label?: string | undefined
  readonly rowsToAdd?: RowsToAdd
}

export const inputFor = <const Name extends string, E, Reg>(name: Name, registry: Reg & Inputs) => {
  const warned = new Set<string>()
  const drawOne = drawFrom<Name>(registry)
  const draw = <M>(h: Html.H<M>, path: string, options: DrawOptions = {}) => {
    const { kind } = options
    if (kind !== undefined && registry[kind] === undefined && !warned.has(kind)) {
      warned.add(kind)
      console.warn(`OmegaForm ${name}: no renderer for the kind "${kind}", drawing a text input`)
    }
    return drawOne(h, path, options)
  }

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
