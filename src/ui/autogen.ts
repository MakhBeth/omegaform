import { Array as Arr, Match, Predicate, Schema } from "effect"
import { type Component, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { typeLabel } from "../core/label.ts"
import type { Node } from "../core/meta.ts"
import { type Block, outline } from "../core/outline.ts"
import { isRowKey, type NamedPath, nameOf, type PathAt, segments } from "../core/path.ts"
import { indexPath } from "../core/state.ts"
import { type Classes, marked } from "./classes.ts"
import { FormMessage, type Made, Report } from "./form.ts"
import type { inputFor } from "./input.ts"
import { detect } from "./inputs/detect.ts"
import { addId, rowPartsFor } from "./rows.ts"
import { sectionPartsFor } from "./sections.ts"

const PartMessage = UiSchema.TaggedEnum({
  AddedRow: { path: Schema.String },
  RemovedRow: { path: Schema.String },
  AddedStruct: { path: Schema.String },
  RemovedStruct: { path: Schema.String }
})

const Names = Schema.UndefinedOr(Schema.Array(Schema.String))

const drawable = (node: Node): boolean => detect(node) !== "unknown"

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

export const autoGenFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form, i18nNamespace, readField, root }: Made<Name, T, E, A, R>,
  drawInput: ReturnType<typeof inputFor<Name, T, E, A, R, unknown>>["draw"],
  classes: Classes
) => {
  const warned = new Set<string>()
  const warn = (field: string) => {
    if (warned.has(field)) return
    warned.add(field)
    console.warn(`OmegaForm ${name}: AutoGen can't draw "${field}". Give it a function in \`draw\``)
  }

  const AutoGen = Html.component({
    name: `${name}AutoGen`,
    props: Schema.Struct({
      pick: Names,
      omit: Names,
      order: Names,
      labels: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
      /** The names in `draw`. The functions stay in `view`. */
      drawn: Schema.Array(Schema.String)
    }),
    model: Schema.Null,
    message: PartMessage,
    reads: {
      form: {
        provider: Form,
        report: (_model, { labels, omit, pick }) => Report.Generated({ pick, omit, labels })
      }
    }
  }).make({
    init: () => null,
    update: {
      AddedRow: ($, { path }) => $.send(Form, FormMessage.AddedRow({ path })),
      RemovedRow: ($, { path }) => $.send(Form, FormMessage.RemovedRow({ path })),
      AddedStruct: ($, { path }) => $.send(Form, FormMessage.AddedStruct({ path })),
      RemovedStruct: ($, { path }) => $.send(Form, FormMessage.RemovedStruct({ path }))
    },
    parts: (p) => {
      const { form } = p.reads
      const prefix = form.summary ?? p.id("rows")
      return {
        form,
        array: rowPartsFor(p, form, classes, {
          added: (path) => PartMessage.AddedRow({ path }),
          removed: (path) => PartMessage.RemovedRow({ path })
        }, prefix),
        section: sectionPartsFor(p, form, classes, {
          added: (path) => PartMessage.AddedStruct({ path }),
          removed: (path) => PartMessage.RemovedStruct({ path })
        }),
        id: (part: "list-title" | "add", path: string) => part === "add" ? addId(prefix, path) : p.id(part, path)
      }
    }
  })

  type FormShared = Component.Shared.Of<typeof Form>

  return <M, D = never>(h: Html.H<M>, options: AutoGenOptions<E, M, D | FormShared> = {}) => {
    type Content = View.Content<M, D | FormShared>
    const { draw = {}, labelMap = {}, omit, order, pick } = options
    // SAFETY: the keys are names, and `outline` pairs the name of a function with a path that has it.
    const custom = draw as Readonly<Record<string, ((path: string) => Drawn<M, D | FormShared>) | undefined>>
    // SAFETY: the keys are names too.
    const labels = labelMap as Readonly<Record<string, string | undefined>>
    const drawn = Object.keys(custom).filter((field) => Predicate.isFunction(custom[field]))

    return AutoGen(h, {
      // Two of them need a key each, and it has to last while the options change: no two pick the same field.
      key: pick === undefined ? "" : `pick ${pick[0]}`,
      props: { pick, omit, order, labels, drawn },
      view: ({ array, form, id, section }) => {
        const { state, trans } = form
        const removeText = trans?.("form.remove_part") ?? "Remove"
        const at = (path: string) => indexPath(state.rowKeys, path) ?? path
        const fieldAt = (path: string) => readField(form, at(path), { label: labels[nameOf(path)] })

        const tagLabel = (path: string): string => {
          const around = segments(path).slice(0, -1)
          const union = fieldAt(around.join("."))
          const given = labels[nameOf(path)]
          const last = around.at(-1)
          return last === undefined || isRowKey(last)
            ? typeLabel({ path: at(path), node: union.node, label: given, trans, i18nNamespace })
            : given ?? union.label
        }

        const drawBlock = (block: Block): ReadonlyArray<Content> =>
          Match.value(block).pipe(
            Match.discriminatorsExhaustive("type")({
              field: ({ name, path }) => [drawInput(h, path, { label: labels[name], rowsToAdd: "all" })],
              tag: ({ path }) => [drawInput(h, path, { label: tagLabel(path), rowsToAdd: "all" })],
              custom: ({ name, path }) => [h.div.key(path).children(custom[name]?.(path))],
              undrawn: ({ name }) => {
                warn(name)
                return []
              },
              absent: ({ path }) => {
                const { label } = fieldAt(path)
                return [
                  section(path).add(h.button.key(path)).children(trans?.("form.add_section", { label }) ?? `Add ${label}`)
                ]
              },
              section: ({ blocks, optional, path }) => {
                const parts = section(path)
                const root = h.fieldset.key(path)
                return [
                  (optional ? parts.root(root) : root.attrs(marked(classes, "section"))).children(
                    parts.title(h.legend).children(fieldAt(path).label),
                    blocks.flatMap(drawBlock),
                    optional ? parts.remove(h.button).children(removeText) : null
                  )
                ]
              },
              list: ({ path, rows }) => {
                const { label } = fieldAt(path)
                const parts = array(path)
                const titleId = id("list-title", path)
                return [
                  h.div.key(path).children(
                    h.p.attrs({ ...marked(classes, "list-title"), id: titleId }).children(label),
                    Arr.zipWith(rows, parts.rows, ({ blocks, index, path, plain }, row) => {
                      const params = { label: readField(form, at(path)).node?.title ?? label, row: index + 1 }
                      const title = trans?.("form.row_title", params) ?? `${params.label} ${params.row}`
                      return row.root(h.fieldset).children(
                        row.title(h.legend.attr("hidden", plain ? "" : undefined)).children(title),
                        plain ? drawInput(h, path, { label: title, rowsToAdd: "outer" }) : blocks.flatMap(drawBlock),
                        row.remove(h.button).children(removeText)
                      )
                    }),
                    parts.error(h.p),
                    parts.add(h.button.attr("aria-labelledby", `${id("add", path)} ${titleId}`))
                      .children(trans?.("form.add_row") ?? "Add another")
                  )
                ]
              }
            })
          )

        return h.div(outline(root, state, { pick, omit, order, drawn: new Set(drawn), drawable }).flatMap(drawBlock))
      }
    })
  }
}
