/** What every input shares: its field, the label, hint, error and tip around its control, and the three calls. */
import { Pipeable, Predicate, Schema, SchemaAST as AST } from "effect"
import type { View as UiView } from "effect/ui"
import type * as Public from "../Input.ts"
import { Html } from "effect/ui/html"
import { get, isIndex, segments } from "../core/path.ts"
import { ask, type Brings, change, FormKey, indexed, leave, type Message, type Report, type Shared, stop } from "./form.ts"
import { isDate } from "../core/form/draft.ts"
import { endOf, isOwn, isRequired, type Kind, kindOf, noteOf, placesAt } from "../core/form/read.ts"
import type { Words } from "../core/form/words.ts"

type Attrs = Readonly<Record<string, string | undefined>>

export interface Options {
  readonly label?: string
  readonly hint?: string
  readonly tip?: string
  readonly required?: boolean
  readonly validateOnBlur?: boolean
  readonly attrs?: Attrs
}

export interface Field<V = unknown> extends Pick<Shared, "form" | "model"> {
  readonly path: string
  readonly kind: Kind | undefined
  readonly value: V
  readonly label: string
  readonly attrs: Attrs
  readonly options: Options
  /** `undefined` empties the field. */
  readonly change: (value: V | undefined) => Message
  readonly ask: typeof ask
  /** People left it. */
  readonly blur: () => Message | undefined
  /** A text of the form, by key. */
  readonly text: (key: string) => string | undefined
  /** The control of the field, with everything that ties it to its label, hint and error. */
  readonly control: <B extends { readonly attrs: (attrs: Attrs) => B }>(builder: B) => B
  /** The label, hint, error and tip around it. */
  readonly wrap: (control: UiView.Content<Message>) => UiView.Content<Message>
}

type H = Html.H<Message>

/** Draws the control of a field. */
export type Draw = (h: H, field: Field) => UiView.Content<Message>

/** An input: what it draws, and the words only its values need. */
export interface Kit {
  readonly draw: Draw
  readonly words?: Words
  /** What its values need of the form, such as a day that exists. */
  readonly brings?: Brings
  /** Where the value of the field at a path is, when it isn't all of it. */
  readonly at?: (path: string) => string
}

/** `firstName` becomes `First name`. */
const readable = (name: string): string =>
  name.replace(/([A-Z])/g, " $1").trim().toLowerCase().replace(/^./, (first) => first.toUpperCase())

const reserved = ["id", "name", "value"]

const Control = Html.component({
  name: "OmegaFormControl",
  props: Schema.Struct({
    path: Schema.String,
    kit: Schema.declare((_): _ is Kit => true),
    options: Schema.declare((_): _ is Options => true)
  }),
  model: Schema.Null,
  message: Schema.declare((_): _ is Message => true),
  reads: {
    form: { provider: FormKey, report: (_model, { kit, options, path }, id): Report => ({ path, label: options.label, id: id("control"), brings: kit.brings }) }
  }
}).make({
  init: () => null,
  // SAFETY: a control only asks, it never submits.
  update: ($, message) => $.send(FormKey, message as never),
  view: (h) => {
    const { kit, options } = h.props
    const path = indexed(h.props.path)
    const { form, found, model } = h.reads.form
    const [place] = placesAt(form.ast, path, model.draft)
    const kind = place && kindOf(place)
    if (form.open === undefined && kind?.leaves.flat().some((step) => isOwn(step, "Redacted")) === true) {
      stop(form, `"${path}" is a secret. Add Form.withSecrets`)
    }
    const names = segments(path).filter((key) => !isIndex(key))
    const required = options.required ?? (place !== undefined && isRequired(place))
    const label = options.label
      ?? form.texts?.(`general.fields.${names.join(".")}`)
      ?? noteOf(kind?.steps ?? [], "title")
      ?? readable((names.length > 1 ? names.filter((name) => name !== "_tag") : names).at(-1) ?? "")
    const issue = found.find((one) => one.path === path)
    const id = h.id("control")
    const own = Object.entries(options.attrs ?? {}).map(([name, value]) => [name.toLowerCase(), value] as const)
    const { "aria-describedby": more, ...given }: Attrs = Object.fromEntries(
      own.filter(([name]) => !reserved.includes(name))
    )
    const describing: Array<string> = []
    const part = (name: string, text: string | undefined) => {
      if (text === undefined) return null
      if (text !== "") describing.push(`${id}-${name}`)
      return h.p.attrs({ id: `${id}-${name}`, "data-omega-form": name }).children(text)
    }
    const hint = part("hint", options.hint)
    // Always on the page: screen readers announce what changes in an element already there.
    const error = part("error", issue === undefined ? "" : form.say?.(issue, model, form, kit.words))
    const tip = part("tip", options.tip)
    if (more !== undefined) describing.push(more)
    const attrs = {
      id,
      name: path,
      disabled: model.busy ? "" : undefined,
      "aria-required": required ? "true" : undefined,
      "aria-invalid": issue === undefined ? undefined : "true",
      "aria-describedby": describing.join(" ") || undefined,
      ...given
    }
    return kit.draw(h, {
      form,
      model,
      path,
      kind,
      label,
      options,
      value: get(model.draft, path),
      attrs,
      change: (value) => ask(change, { path, value }),
      ask,
      text: (key) => form.texts?.(key, undefined, kit.words),
      blur: () => options.validateOnBlur === true ? ask(leave, path) : undefined,
      control: (builder) => builder.attrs(attrs),
      wrap: (control) =>
        h.div.attr("data-omega-form", "field").children(
          h.label.attrs({ id: `${id}-title`, for: id, "data-omega-form": "label" })
            .children(label, required ? null : ` (${form.texts?.("form.optional") ?? "optional"})`),
          hint,
          h.div.key("control").children(control),
          error,
          tip
        )
    })
  }
})

/** One input: `text(form, "name")`, `text(form)("name")` or `text("name")(form)`. */
type Runs = (...args: ReadonlyArray<unknown>) => UiView.Content<Message> | Runs

const over = (defaults: Options = {}, given: Options = {}): Options => ({
  ...defaults,
  ...given,
  attrs: { ...defaults.attrs, ...given.attrs }
})

export const callWith = (kit: Kit, args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types of `Input` say what comes at each place, and what comes back.
  const [first, second, third] = args as ReadonlyArray<never>
  const drawn = (field: string, options: Options = {}) => {
    const path = kit.at?.(field) ?? field
    // SAFETY: the elements are the ones of any view.
    return Control(Html.tags as never, {
      // The key of a row stays when its index changes, and so do the elements.
      key: path.replace(/\d+#/g, "#"),
      props: { path, kit, options }
    })
  }
  const input = Predicate.isString(first)
    ? () => drawn(first, second)
    : Predicate.isString(second)
      ? drawn(second, third)
      : Object.assign((path: string, options?: Options) => drawn(path, over(second, options)), Pipeable.Prototype)
  // SAFETY: and they say what comes back.
  return input as never
}

export const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

/** Whether the schema has plain text there. A date written as text needs the input that knows its days. */
const isText = (kind: Kind | undefined) =>
  kind === undefined || kind.leaves.some((leaf) => AST.isString(endOf(leaf)) && !leaf.some(isDate))

export const drawText = (type: string, own: Attrs): Draw => (h, field) => {
  const { change, form, kind, path, value } = field
  if (!isText(kind)) stop(form, `"${path}" isn't plain text. Use the input for its type, such as Input.date`)
  return field.wrap(
    field.control(h.input.attrs({ type, "data-omega-form": "input", ...own }))
      .value(Predicate.isString(value) ? value : "")
      // An emptied text says nothing, also where a branch of a union has `""` as a choice.
      .on("input", ({ value }) => change(value === "" ? undefined : value))
      .on("blur", field.blur)
  )
}

const plain = drawText("text", typing)

/* @__NO_SIDE_EFFECTS__ */
export const text: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith({ draw: plain }, args)

const hidden = drawText("password", typing)

/* @__NO_SIDE_EFFECTS__ */
export const password: typeof Public.text = (...args: ReadonlyArray<unknown>) => callWith({ draw: hidden }, args)

/** An input of your own, which edits a `V`: the encoded value of the field. */
/* @__NO_SIDE_EFFECTS__ */
export function make<V>(
  draw: (h: H, field: Field<V | undefined>) => UiView.Content<Message>
): Public.Input<V> {
  // SAFETY: the types take only a field with a `V`.
  return (...args: ReadonlyArray<unknown>) => callWith({ draw: draw as Draw }, args)
}

const extended = (self: Runs, defaults: Options) =>
  Object.assign((...args: ReadonlyArray<unknown>) => {
    // The options come last: after a path, after a form, or after both.
    const at = Predicate.isString(args[1]) ? 2 : 1
    // SAFETY: the types of the input say that its options are at this place.
    return self(...args.slice(0, at), over(defaults, args[at] as Options))
  }, Pipeable.Prototype)

/** The same input with other defaults, for any form or for one. */
/* @__NO_SIDE_EFFECTS__ */
export const withDefaults: typeof Public.withDefaults = (...args: ReadonlyArray<unknown>): never => {
  // SAFETY: the types say that the input comes first when there are two.
  const [first, second] = args as ReadonlyArray<never>
  const input = args.length === 2 ? extended(first!, second!) : (self: Runs) => extended(self, first!)
  // SAFETY: an extended input takes what the given one takes, and gives the same.
  return input as never
}
