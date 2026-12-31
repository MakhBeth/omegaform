/** What every input shares: its field, the label, hint, error and tip around its control, and the three calls. */
import { Pipeable, Predicate, Schema, SchemaAST as AST } from "effect"
import type { View as UiView } from "effect/ui"
import type * as Public from "./input-types.ts"
import { Html } from "effect/ui/html"
import { get, isIndex, segments } from "../core/path.ts"
import { ask, type Brings, change, leave, type Message, type Model, pathIn, perForm, type Report, type Spec, stop } from "./form.ts"
import { isDate } from "../core/form/draft.ts"
import { endOf, isOwn, isRequired, type Kind, kindOf, noteOf, placesAt } from "../core/form/read.ts"
import type { Words } from "../core/form/words.ts"
import type { Params } from "../core/trans.ts"
import { type Attrs, typing } from "./attrs.ts"
import { type Classes, marked } from "./classes.ts"

export interface Options {
  readonly label?: string
  readonly hint?: string
  readonly tip?: string
  readonly required?: boolean
  readonly validateOnBlur?: boolean
  readonly attrs?: Attrs
}

/** What the form knows about a field. The field is drawn again only when some of it changes. */
interface About {
  readonly form: Spec
  readonly path: string
  /** The same with the keys of the rows around it, for what it sends: a row that moved is still the same row. */
  readonly target: string
  /** What the schema has there. */
  readonly kind: Kind | undefined
  readonly value: unknown
  /** What the state of the form has about this field under each name its kit `keeps`. */
  readonly kept: ReadonlyArray<unknown> | undefined
  /** What its kit reads from the rest of the form. */
  readonly more: ReadonlyArray<unknown> | undefined
  readonly busy: boolean
  /** Of the control. Its label has the same with `-label`, and what it `says` with the name of each. */
  readonly id: string
  readonly label: string
  readonly says: Readonly<Record<"hint" | "error" | "tip", string | undefined>>
  readonly required: boolean
}

export interface Field<V = unknown> extends Omit<About, "value"> {
  readonly value: V
  readonly attrs: Attrs
  readonly classes: Classes
  /** The options of this input. */
  readonly given: Options
  /** `undefined` empties the field. */
  readonly change: (value: V | undefined) => Message
  readonly ask: typeof ask
  /** People left it. */
  readonly blur: () => Message | undefined
  /** A text of the form, by key. */
  readonly text: (key: string, params?: Params) => string | undefined
  /** The control of the field, with everything that ties it to its label, hint and error. */
  readonly control: <B extends { readonly attrs: (attrs: Attrs) => B }>(builder: B) => B
  /** The label, hint, error and tip around it. */
  readonly wrap: (
    control: UiView.Content<Message>,
    options?: { readonly labelBeside?: boolean }
  ) => UiView.Content<Message>
}

type H = Html.H<Message>

/** Draws the control of a field. */
export type Draw = (h: H, field: Field) => UiView.Content<Message>

export type Mark = "secret" | "time"

export type DrawWith = (kit: Kit, h: H, field: Field) => UiView.Content<Message>

/** An input: what it draws, and the words only its values need. */
export interface Kit {
  readonly draw: Draw
  readonly words?: Words
  readonly rows?: "all" | "outer"
  /** What is around the control, when it isn't what a text has. */
  readonly wrap?: Wrap
  /** What a post has to say about its text. */
  readonly mark?: Mark
  /** What its values need of the form, such as a day that exists. */
  readonly brings?: Brings
  /** Whether the field needs an answer, when the schema at its path can't say. */
  readonly required?: (form: Spec, model: Model, path: string) => boolean | undefined
  /** The names under which it keeps something about its field in the state of the form. */
  readonly keeps?: ReadonlyArray<string>
  /** What it needs from the rest of the form to draw. */
  readonly more?: (form: Spec, model: Model, path: string) => ReadonlyArray<unknown>
  /** Where the value of the field at a path is, when it isn't all of it. */
  readonly at?: (path: string) => string
}

/** `firstName` becomes `First name`. */
const readable = (name: string): string =>
  name.replace(/([A-Z])/g, " $1").trim().toLowerCase().replace(/^./, (first) => first.toUpperCase())

export const labelOf = (form: Spec, path: string, kind: Kind | undefined): string => {
  const names = segments(path).filter((key) => !isIndex(key))
  return form.texts?.(`general.fields.${names.join(".")}`)
    ?? noteOf(kind?.steps ?? [], "title")
    ?? readable((names.length > 1 ? names.filter((name) => name !== "_tag") : names).at(-1) ?? "")
}

/**
 * Puts the label, hint, error and tip around a control. `isBeside` for a checkbox, whose label comes after it: a kit
 * that asks for it brings the `wrap` that knows it.
 */
export type Wrap = (h: H, field: Field, control: UiView.Content<Message>, isBeside: boolean) => UiView.Content<Message>

export const lineOf = (h: H, { classes, id, says }: Field, name: "hint" | "error" | "tip") =>
  says[name] === undefined ? null : h.p.attrs({ ...marked(classes, name), id: `${id}-${name}` }).children(says[name])

export const nameOf = (h: H, { classes, id, label }: Field, optional: string | null) =>
  h.label.attrs({ ...marked(classes, "label"), id: `${id}-label`, for: id }).children(label, optional)

export const wrap: Wrap = (h, field, control) =>
  h.div.attrs(marked(field.classes, "field")).children(
    nameOf(h, field, field.required ? null : ` (${field.form.texts?.("form.optional") ?? "optional"})`),
    lineOf(h, field, "hint"),
    h.div.children(control),
    lineOf(h, field, "error"),
    lineOf(h, field, "tip")
  )

export const kitProps = {
  kit: Schema.declare((_): _ is Kit => true),
  options: Schema.declare((_): _ is Options => true)
}

const inputOf = /* @__PURE__ */ perForm((key) => {
  const Control = Html.component({
    name: `${key.name}Control`,
    props: Schema.Struct({ ...kitProps, about: Schema.declare((_): _ is About => true) }),
    model: Schema.Null,
    message: Schema.declare((_): _ is Message => true)
  }).make({
    init: () => null,
    // SAFETY: a control only asks, it never submits.
    update: ($, message) => $.send(key, message as never),
    view: (h) => {
      const { about, kit, options } = h.props
      const { busy, form, id, path, required, says, target } = about
      const own = Object.entries(options.attrs ?? {}).map(([name, value]) => [name.toLowerCase(), value] as const)
      const { "aria-describedby": more, id: _id, name: _name, value: _value, ...given }: Attrs = Object.fromEntries(own)
      const attrs = {
        id,
        name: path,
        disabled: busy ? "" : undefined,
        "aria-required": required ? "true" : undefined,
        "aria-invalid": says.error ? "true" : undefined,
        "aria-describedby": Object.entries(says)
          .flatMap(([name, text]) => text ? [`${id}-${name}`] : []).concat(more ?? []).join(" ") || undefined,
        ...given
      }
      const field: Field = {
        ...about,
        classes: form.classes ?? {},
        given: options,
        attrs,
        change: (value) => ask(change, { path: target, value }),
        ask,
        text: (key, params) => form.texts?.(key, params, kit.words),
        blur: () => options.validateOnBlur === true ? ask(leave, { path: target }) : undefined,
        control: (builder) => builder.attrs(attrs),
        wrap: (control, { labelBeside = false } = {}) => (form.wrap ?? kit.wrap ?? wrap)(h, field, control, labelBeside)
      }
      return form.draw?.(kit, h, field) ?? kit.draw(h, field)
    }
  })

  return Html.component({
    name: `${key.name}Input`,
    props: Schema.Struct({ ...kitProps, path: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: {
      form: {
        provider: key,
        report: (_model, { kit, options, path }, id): Report => ({
          path,
          label: options.label,
          id: id("control"),
          kit
        })
      }
    }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { kit, options } = h.props
      const { form, found, model } = h.reads.form
      const path = pathIn(model, h.props.path)
      // Its row is gone, and so will the field be on the next draw.
      if (path === undefined) return h.span()
      const [place] = placesAt(form.ast, path, model.draft)
      const kind = place && kindOf(place)
      if (form.open === undefined && kind?.leaves.flat().some((step) => isOwn(step, "Redacted")) === true) {
        stop(form, `"${path}" needs Form.withSecrets`)
      }
      const issue = found.find((one) => one.path === path)
      return Control(h, {
        props: {
          kit,
          options,
          about: {
            form,
            path,
            target: h.props.path,
            kind,
            value: get(model.draft, path),
            kept: kit.keeps?.map((name) => model.at[name]?.[path]),
            more: kit.more?.(form, model, path),
            busy: model.busy,
            id: h.id("control"),
            label: options.label ?? labelOf(form, path, kind),
            // The error is always on the page: screen readers announce what changes in an element already there.
            says: {
              hint: options.hint,
              error: issue ? form.say?.(issue, model, form, kit.words) : "",
              tip: options.tip
            },
            required: options.required ?? kit.required?.(form, model, path)
              ?? (place !== undefined && isRequired(place))
          }
        }
      })
    }
  })
})

/** One input: `text(form, "name")`, `text(form)("name")` or `text("name")(form)`. */
type Runs = (...args: ReadonlyArray<unknown>) => UiView.Content<Message> | Runs

const over = (defaults: Options = {}, given: Options = {}): Options => ({
  ...defaults,
  ...given,
  attrs: { ...defaults.attrs, ...given.attrs }
})

/** `componentOf` draws the field, when it isn't the input itself. */
export const callWith = (kit: Kit, args: ReadonlyArray<unknown>, componentOf = inputOf): never => {
  // SAFETY: the types of `Input` say what comes at each place, and what comes back.
  const [first, second, third] = args as ReadonlyArray<never>
  const drawn = (field: string, options: Options = {}) => {
    const path = kit.at?.(field) ?? field
    // SAFETY: the elements are the ones of any view.
    return componentOf(first!)(Html.tags as never, { key: path, props: { path, kit, options } })
  }
  const input = Predicate.isString(first)
    ? (form: {}) => callWith(kit, [form, first, second], componentOf)
    : Predicate.isString(second)
      ? drawn(second, third)
      : Object.assign((path: string, options?: Options) => drawn(path, over(second, options)), Pipeable.Prototype)
  // SAFETY: and they say what comes back.
  return input as never
}

/** Whether the schema has plain text there. A date written as text needs the input that knows its days. */
const isText = (kind: Kind | undefined) =>
  kind === undefined || kind.leaves.some((leaf) => AST.isString(endOf(leaf)) && !leaf.some(isDate))

/** What every text control does with its text. */
export const typed = ({ change, form, kind, path, value }: Field) => {
  if (!isText(kind)) stop(form, `"${path}" needs its own input`)
  return {
    text: Predicate.isString(value) ? value : "",
    // An emptied text says nothing, also where a branch of a union has `""` as a choice.
    onInput: ({ value }: { readonly value: string }) => change(value === "" ? undefined : value)
  }
}

export const drawText = (type: string, own: Attrs): Draw => (h, field) => {
  const { onInput, text } = typed(field)
  return field.wrap(
    field.control(h.input.attrs({ ...marked(field.classes, "input"), type, ...own }))
      .value(text)
      .on("input", onInput)
      .on("blur", field.blur)
  )
}

export const textKit: Kit = { draw: /* @__PURE__ */ drawText("text", typing) }

/**
 * A text in one line. Use `Input.email` for an email address: this one takes such a field too, but it has no autofill,
 * and only says "Enter a valid value" when the address is wrong.
 */
/* @__NO_SIDE_EFFECTS__ */
export const text: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(textKit, args)

export const passwordKit: Kit = { draw: /* @__PURE__ */ drawText("password", typing), mark: "secret" }

/* @__NO_SIDE_EFFECTS__ */
export const password: Public.TextInput = (...args: ReadonlyArray<unknown>) => callWith(passwordKit, args)

const extended = (self: Runs, defaults: Options) =>
  Object.assign((...args: ReadonlyArray<unknown>) => {
    // The options come last: after a path, after a form, or after both.
    const at = Predicate.isString(args[1]) ? 2 : 1
    // SAFETY: the types of the input say that its options are at this place.
    return self(...args.slice(0, at), over(defaults, args[at] as Options))
  }, Pipeable.Prototype)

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
export const withDefaults: Public.WithDefaults = (...args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types say that the input comes first when there are two.
  const [first, second] = args as ReadonlyArray<never>
  const input = args.length === 2 ? extended(first!, second!) : (self: Runs) => extended(self, first!)
  // SAFETY: an extended input takes what the given one takes, and gives the same.
  return input as never
}
