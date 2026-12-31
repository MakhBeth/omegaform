/** Draws the fields of a schema by itself, with its sections, lists and unions. */
import { Array as Arr, Console, Effect, Match, Predicate, Result, Schema, type SchemaAST as AST } from "effect"
import { Command, Component, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { isKept } from "../core/form/blank.ts"
import { isGiven, madeUpIn, remembering } from "../core/form/missing.ts"
import { pathsOf } from "../core/form/model.ts"
import { type Block, leavesOut, outline, type Selection } from "../core/form/outline.ts"
import { type Kind, kindAt, noteOf } from "../core/form/read.ts"
import type { Choice } from "../core/options.ts"
import { contains, get, isRowKey, type NamedPath, nameOf, parentOf, type PathAt, segments } from "../core/path.ts"
import type * as Public from "./types.ts"
import { chosenAt, isDrawable, kitsFor } from "./any.ts"
import { marked } from "./classes.ts"
import {
  type Brings,
  type Form,
  type Inside,
  type Message,
  type IdOf,
  type Model,
  perForm,
  type Next,
  pathIn,
  type Report,
  type Spec,
  toWrong,
  using
} from "./form.ts"
import type { AnyInput, ChoiceInput, Input } from "./input-types.ts"
import { callWith, type Kit, kitProps, labelOf } from "./input.ts"
import { partsOf as rowsOf } from "./rows.ts"
import { sectionOf } from "./section.ts"

/** What a function in `draw` may return. */
type Drawn<M, R> = View.Content<M, R> | string | false | null | View.Children<M, R>

/** Every name is a path without row numbers: `people.name` is the name of each person. */
export interface AutoGenOptions<E, M, R> {
  /** Draws only these fields. `"address"` takes all of it. */
  readonly pick?: ReadonlyArray<NamedPath<E>>
  /** Leaves these out, and wins over `pick`. */
  readonly omit?: ReadonlyArray<NamedPath<E>>
  /** These come first, each inside its own section. */
  readonly order?: ReadonlyArray<NamedPath<E>>
  /** Labels by name, taking precedence over translations and titles. They don't apply to what `draw` renders. */
  readonly labelMap?: { readonly [K in NamedPath<E>]?: string }
  /**
   * Renders a field, or a whole section, list or union, by hand. Pass `path` to `Input`: in a list, it points to the
   * current row.
   */
  readonly draw?: { readonly [K in NamedPath<E>]?: (path: PathAt<E, K>) => Drawn<M, R> }
}

// Fields left out

type Labels = ReadonlyMap<string, string | undefined>

/** What one of them says to its form. */
export interface Generated extends Selection {
  readonly labels: Labels
}

const LogMissing = Command.make(
  "OmegaForm.logMissing",
  { args: { form: Schema.String, names: Schema.Array(Schema.String) } },
  ({ form, names }) =>
    Effect.forEach(names, (name) =>
      Console.error(
        `OmegaForm ${form}: "${name}" isn't on the page and nobody gave it a value. `
        + "Put it in `initial`, or give it a default in the schema"
      ), { discard: true }).pipe(Effect.as(Component.noop))
)

const none: ReadonlyArray<string> = []

/** The fields that each of them leaves out, that nobody draws and nobody gave a value. */
const missingWith = (parts: ReadonlyArray<Report>, props: { readonly initial?: unknown }) => {
  const all = parts.flatMap(({ generated }) => generated ?? [])
  const outs = all.map(leavesOut)
  const isOut = (name: string, ast: AST.AST) => outs.every((leaves) => leaves(name, ast))
  // Otherwise every edit of a valid form would walk the whole draft for nothing.
  if (!all.every(({ omit = none, pick }) => pick !== undefined || omit.length > 0)) return () => none
  return ({ ast, filled, open }: Spec, model: Model): ReadonlyArray<string> => {
    const kept = filled?.(model.draft).kept ?? new Map()
    const drawn = parts.flatMap(({ path }) => path === "" ? [] : pathIn(model, path) ?? [])
    return madeUpIn(ast, model.draft, isOut).filter((path) =>
      !drawn.some((one) => contains(one, path)) && isKept(kept, path)
      && !isGiven(model, open?.(props.initial) ?? props.initial, path)
    )
  }
}

const marksOf = (paths: ReadonlyArray<string>) => Object.fromEntries(paths.map((path) => [path, true]))

/** A submit stops at a field that people can't see and that has no value. */
const brings: Brings = (form, _, { parts, props }) => {
  const missingIn = missingWith(parts, props)
  /** Those the last submit stopped at. */
  const reported = (model: Model) => {
    const known = model.at["missing"]
    return known === undefined ? none : missingIn(form, model).filter((path) => path in known)
  }
  const submit: Spec["submit"] = (model, value, now, props) => {
    if (model.busy) return { model }
    const missing = missingIn(form, model)
    const { gone, missing: _, ...at } = model.at
    if (missing.length === 0) {
      // Whatever goes out now was given: it can come back from the server as it is.
      const given = Object.fromEntries(
        madeUpIn(form.ast, model.draft, () => true).map((path) => [path, get(model.draft, path)])
      )
      return form.submit({ ...model, at: { ...at, given } }, value, now, props)
    }
    const shown = Result.match(form.check(model.draft), { onSuccess: () => none, onFailure: pathsOf })
    const next: Next = {
      model: {
        ...model,
        submitted: true,
        checked: true,
        shown,
        at: { ...at, ...(gone && { gone }), missing: marksOf(missing) }
      },
      run: [
        ...toWrong(now),
        LogMissing.make({ form: form.name, names: Arr.dedupe(missing.map(nameOf)) })
      ]
    }
    return next
  }
  const settle = remembering(form.settle)
  return {
    ...form,
    submit,
    // One that comes back later waits for the next submit.
    settle: (ast, model, next, path) => {
      const settled = settle(ast, model, next, path)
      if (model.at["missing"] === undefined) return settled
      const still = reported({ ...model, ...settled, edited: [...model.edited, path] })
      return { ...settled, at: { ...settled.at, missing: marksOf(still) } }
    },
    found: (model, now) => {
      const found = form.found(model, now)
      const more = reported(model).filter((path) => !found.some((one) => one.path === path))
      return [...found, ...more.map((path) => ({ path, issues: [] }))]
    },
    lacks: (model) => form.lacks?.(model) === true || missingIn(form, model).length > 0
  }
}

/** The label of the choice of a union at the root or in a row, where nothing else names it. */
export const branchLabelOf = ({ texts }: Spec, path: string, union: Kind | undefined): string =>
  texts?.(`general.fields.${nameOf(path)}`) ?? noteOf(union?.steps ?? [], "title") ?? "Type"

// Drawing

type Around = Parameters<typeof callWith>[2]

/** A summary adds the rows around a field to the label it got here. */
interface Kits {
  readonly all: Kit
  readonly outer: Kit
  /** What draws them, when it isn't the input itself. */
  readonly drawn: Around | undefined
}

const generatorOf = /* @__PURE__ */ perForm((key) =>
  Html.component({
    name: `${key.name}AutoGen`,
    props: Schema.Struct({
      generated: Schema.declare((_): _ is Generated => true),
      order: Schema.UndefinedOr(Schema.Array(Schema.String)),
      /** The names in `draw`. The functions stay in `view`. */
      drawn: Schema.Array(Schema.String)
    }),
    model: Schema.Null,
    message: Schema.declare((_): _ is Message => true),
    reads: {
      form: {
        provider: key,
        report: (_model: null, { generated }: { readonly generated: Generated }, id: IdOf) => ({
          path: "",
          id: id("rows"),
          kit: { brings, leavesOut },
          generated
        })
      }
    }
  }).make({
    init: () => null,
    // SAFETY: its buttons only ask, they never submit.
    update: ($, message) => $.send(key, message as never),
    parts: (p) => {
      const { found, model, parts, ...shared } = p.reads.form
      const form = using(shared.form, { parts, props: {} })
      // The summary links a list to the button that adds a row, and so does its title.
      const summary = form.summary ?? { id: p.id("rows"), focus: () => [] }
      const inside: Inside = { form: { ...form, summary }, found, model, page: p }
      return { inside, summary: summary.id, titleId: (path: string) => p.id("list-title", path) }
    }
  })
)

const warned = new WeakMap<AST.AST, Set<string>>()

/** Once for each field of a form. */
const warn = ({ ast, name }: Spec, field: string) => {
  const said = warned.get(ast) ?? new Set()
  warned.set(ast, said)
  const text = `OmegaForm ${name}: AutoGen can't draw "${field}". Give it a function in \`draw\``
  if (said.has(text)) return
  said.add(text)
  console.warn(text)
}

type InForm = Component.Shared.Of<Form>
type Content = View.Content<Message, InForm>
type Custom = ReadonlyMap<string, (path: string) => Content>

/** Draws the blocks of a form. */
const drawingOf = (h: Html.H<Message>, { inside, summary, titleId }: {
  readonly inside: Inside
  readonly summary: string
  readonly titleId: (path: string) => string
}, { all, drawn, outer }: Kits, labels: Labels, custom: Custom) => {
  const { form, model } = inside
  const { ast } = form
  const removeText = form.texts?.("form.remove_part") ?? "Remove"
  const at = (path: string) => pathIn(model, path) ?? path
  const kindOfField = (path: string) => kindAt(ast, at(path), model.draft)
  const titleOf = (path: string) => noteOf(kindOfField(path)?.steps ?? [], "title")
  const labelAt = (path: string) => labels.get(nameOf(path)) ?? labelOf(form, at(path), kindOfField(path))
  // SAFETY: an input is the content of any view.
  const input = (kit: Kit, path: string, label: string | undefined): Content =>
    callWith(kit, [{ form }, path, { label }], drawn)

  const tagLabel = (path: string): string => {
    const union = parentOf(path)
    const given = labels.get(nameOf(path))
    if (given !== undefined) return given
    // At the root and in a row, nothing else names it.
    return union === "" || isRowKey(segments(union).at(-1) ?? "")
      ? branchLabelOf(form, path, kindOfField(union))
      : labelAt(union)
  }

  const drawBlock = (block: Block): ReadonlyArray<Content> =>
    Match.value(block).pipe(
      Match.discriminatorsExhaustive("type")({
        field: ({ name, path }) => [input(all, path, labels.get(name))],
        tag: ({ path }) => [input(all, path, tagLabel(path))],
        custom: ({ name, path }) => [h.div.key(path).children(custom.get(name)?.(path))],
        undrawn: ({ name }) => {
          warn(form, name)
          return []
        },
        absent: ({ path }) => {
          const label = labelAt(path)
          return [
            sectionOf(inside, path).add(h.button.key(path))
              .children(form.texts?.("form.add_section", { label }) ?? `Add ${label}`)
          ]
        },
        section: ({ blocks, optional, path }) => {
          const parts = sectionOf(inside, path)
          const root = h.fieldset.key(path)
          return [
            (optional ? parts.root(root) : root.attrs(marked(form.classes ?? {}, "section"))).children(
              parts.title(h.legend).children(labelAt(path)),
              blocks.flatMap(drawBlock),
              optional ? parts.remove(h.button).children(removeText) : null
            )
          ]
        },
        list: ({ path, rows }) => {
          const label = labelAt(path)
          const parts = rowsOf(inside, path)
          return [
            h.div.key(path).children(
              h.p.attrs({ ...marked(form.classes ?? {}, "list-title"), id: titleId(path) }).children(label),
              Arr.zipWith(rows, parts.rows, ({ blocks, index, path, plain }, row) => {
                const params = { label: titleOf(path) ?? label, row: index + 1 }
                const title = form.texts?.("form.row_title", params) ?? `${params.label} ${params.row}`
                return row.root(h.fieldset).children(
                  row.title(h.legend.attr("hidden", plain ? "" : undefined)).children(title),
                  plain ? input(outer, path, title) : blocks.flatMap(drawBlock),
                  row.remove(h.button).children(removeText)
                )
              }),
              parts.error(h.p),
              parts.add(h.button.attr("aria-labelledby", `${summary}-${at(path)} ${titleId(path)}`))
                .children(form.texts?.("form.add_row") ?? "Add another")
            )
          ]
        }
      })
    )
  return drawBlock
}

type AnyOptions = Selection & {
  readonly order?: ReadonlyArray<string>
  readonly labelMap?: Readonly<Record<string, string | undefined>>
  readonly draw?: Readonly<Record<string, ((path: string) => Content) | undefined>>
}

const fieldsWith = (kit: Kit, drawn?: Around) => {
  const kits: Kits = { all: { ...kit, rows: "all" }, outer: { ...kit, rows: "outer" }, drawn }
  return (of: {}, { draw = {}, labelMap = {}, omit, order, pick }: AnyOptions = {}): Content => {
    const custom: Custom = new Map(
      Object.entries(draw).flatMap(([name, own]) => Predicate.isFunction(own) ? [[name, own]] : [])
    )
    const labels: Labels = new Map(Object.entries(labelMap))
    // SAFETY: the elements are the ones of any view.
    const h: Html.H<Message> = Html.tags as never
    return generatorOf(of)(h, {
      // Two of them need a key each, and it has to last while the options change: no two pick the same field.
      key: pick === undefined ? "" : `pick ${pick[0]}`,
      props: { generated: { pick, omit, labels }, order, drawn: [...custom.keys()] },
      view: (parts) => {
        const { form, model } = parts.inside
        const blocks = outline(form.ast, model, {
          pick,
          omit,
          order,
          drawn: new Set(custom.keys()),
          drawable: isDrawable
        })
        return h.div(blocks.flatMap(drawingOf(h, parts, kits, labels, custom)))
      }
    })
  }
}

/** Draws every field of a form, or those you pick. */
export interface FieldsInput {
  <Name extends string, T, E, M = never, D = never>(
    form: Public.Fields<Name, E, T>,
    options?: AutoGenOptions<E, M, D | Component.Shared<Name>>
  ): View.Content<M, D | Component.Shared<Name>>
}

/** The fields, each drawn by the same kit. */
export const fieldsOf = (kit: Kit, drawn?: Around): FieldsInput => {
  const draw = fieldsWith(kit, drawn)
  // SAFETY: the types say what each function in `draw` gets, and what comes back.
  return (form, options) => draw(form, options as never) as never
}

const kit = /* @__PURE__ */ (() => kitsFor({})(undefined)!)()

/**
 * Every field of a form, drawn as the schema says, with its sections, lists and unions. In a form with lists, also put
 * `Feedback.status`.
 *
 * A field left out by `omit` or `pick` is still saved. If it needs a value and nobody gives one, it stops the submit.
 *
 * **Example** (Most of it by itself)
 *
 * ```ts
 * AutoGen.fields(form, {
 *   omit: ["id"],
 *   labelMap: { "people.name": "Full name" },
 *   draw: { notes: (path) => Input.textarea(form, path) }
 * })
 * ```
 */
export const fields = /* @__PURE__ */ fieldsOf(kit)

/** One input, drawn as the schema says. It is called as any other input. */
/* @__NO_SIDE_EFFECTS__ */
export const input: AnyInput = (...args: ReadonlyArray<unknown>) => callWith(kit, args)

type Takes<V> = Input<V, never, never>

/** The two that draw what the schema says. */
export interface Drawing {
  readonly fields: FieldsInput
  readonly input: AnyInput
}

/** The inputs that take the place of those the schema picks. The names are the ones in `Input`. */
export interface Inputs {
  readonly text?: Takes<string>
  readonly email?: Takes<string>
  readonly number?: Takes<number>
  readonly date?: Takes<string>
  readonly checkbox?: Takes<boolean>
  /** One of a list, and the branch of a union. */
  readonly radio?: Takes<Choice> | ChoiceInput<never>
  /** Several of a list. */
  readonly checkboxes?: Takes<ReadonlyArray<Choice>> | ChoiceInput<never, ReadonlyArray<Choice>>
}

const names = new Map<ReturnType<typeof chosenAt>, keyof Inputs>([
  ["string", "text"],
  ["email", "email"],
  ["number", "number"],
  ["date", "date"],
  ["boolean", "checkbox"],
  ["radio", "radio"],
  ["checkboxes", "checkboxes"]
])

type Draws = (...args: ReadonlyArray<unknown>) => View.Content<never, InForm>

/** The kit of the inputs an app gives, each for what the schema would pick. */
interface PickedKit extends Kit {
  readonly inputs: Inputs
}

const pickedOf = /* @__PURE__ */ perForm((key) =>
  Html.component({
    name: `${key.name}Picked`,
    props: Schema.Struct({
      ...kitProps,
      kit: Schema.declare((_): _ is PickedKit => true),
      path: Schema.String
    }),
    model: Schema.Null,
    message: Schema.Never,
    reads: {
      form: {
        provider: key,
        report: (_model: null, { kit, path }: { readonly kit: PickedKit; readonly path: string }, id: IdOf) => ({
          path: "",
          around: path,
          id: id("picked"),
          kit
        })
      }
    }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { kit: { inputs }, options, path } = h.props
      const { form, model } = h.reads.form
      const at = pathIn(model, path)
      // Its row is gone, and so will the field be on the next draw.
      if (at === undefined) return h.span()
      const name = names.get(chosenAt(form, model, at))
      // SAFETY: the types of `Inputs` say that it takes such a field.
      const own: Draws = ((name && inputs[name]) ?? input) as never
      return own({ form }, path, options)
    }
  })
)

/**
 * The same two with other inputs, such as those of your design system. The schema still says which one a field gets.
 *
 * **Example** (A list to open instead of radio buttons)
 *
 * ```ts
 * export const Own = AutoGen.withInputs({
 *   text: Input.withDefaults(Input.text, { attrs: { class: "wide" } }),
 *   radio: Input.select
 * })
 *
 * // In a view.
 * Own.fields(form)
 * ```
 */
/* @__NO_SIDE_EFFECTS__ */
export const withInputs = (inputs: Inputs): Drawing => {
  const picking: PickedKit = { ...kit, inputs }
  // SAFETY: it takes the props of an input, and its kit is always `picking`.
  const drawn: Around = pickedOf as never
  return {
    fields: fieldsOf(picking, drawn),
    input: (...args: ReadonlyArray<unknown>) => callWith(picking, args, drawn)
  }
}
