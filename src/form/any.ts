/** An input that looks at the schema to choose how a field is drawn, or at the name of a kind. */
import { SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import type { FieldMeta } from "../core/meta.ts"
import { listedIn } from "../core/form/choices.ts"
import { isDate } from "../core/form/draft.ts"
import { longest } from "../core/form/limits.ts"
import { metaOf } from "../core/form/meta.ts"
import { endOf, type Kind, kindOf, placesAt } from "../core/form/read.ts"
import { everyWord } from "../core/form/all.ts"
import { autocompleteInput, autocompleteMultipleInput } from "../ui/inputs/autocomplete.ts"
import { checkboxesInput } from "../ui/inputs/checkboxes.ts"
import { multipleInput } from "../ui/inputs/multiple.ts"
import { radioInput } from "../ui/inputs/radio.ts"
import { selectInput } from "../ui/inputs/select.ts"
import type { AnyRenderer, Builtins } from "../ui/renderer.ts"
import { wrapBeside } from "./beside.ts"
import { branching, isNeeded } from "./branch.ts"
import { checkboxKit } from "./checkbox.ts"
import { choiceKit } from "./choice.ts"
import { dateKit } from "./date.ts"
import { emailKit } from "./email.ts"
import type { Model, Spec } from "./form.ts"
import { type Draw, type Field, type Kit, type Mark, passwordKit, textKit } from "./input.ts"
import { numberKit } from "./number.ts"
import { rangeKit } from "./range.ts"
import { around, brings, drawnWhole, metaAt } from "./renderer.ts"
import { colorKit, searchKit, telKit, textareaKit, urlKit } from "./texts.ts"
import { timeKit } from "./time.ts"
import { keeps } from "./typed.ts"

/** Only under 20, the width browsers already use: a bigger `size` would leave a narrow page. */
const sizeOf = (kind: Kind | undefined): string | undefined => {
  const most = longest(kind)
  return most < 20 ? `${most}` : undefined
}

/** A short text gets a short control. */
const sized = (draw: Draw): Draw => (h, field) =>
  draw(h, { ...field, control: (builder) => field.control(builder.attrs({ size: sizeOf(field.kind) })) })

/** The choices of the built-in ones, which know nothing of what else an app may ask. */
const choosing = (renderer: AnyRenderer): Draw => (h, field) => {
  const [,, ...more] = field.more ?? []
  return choiceKit(renderer).draw(h, { ...field, ...branching(field), more })
}

/** Text also where the schema has something else: the kind was asked for by name, or there is no better one. */
const anyText = ({ draw }: Kit): Draw => (h, field) => {
  const [leaf = []] = field.kind?.leaves ?? []
  const isText = AST.isString(endOf(leaf)) && !leaf.some(isDate)
  return draw(h, isText ? field : { ...field, kind: undefined })
}

const builtins = (): Readonly<Record<keyof Builtins, Draw>> => ({
  string: sized(anyText(textKit)),
  unknown: sized(anyText(textKit)),
  email: sized(anyText(emailKit)),
  password: sized(anyText(passwordKit)),
  textarea: anyText(textareaKit),
  tel: sized(anyText(telKit)),
  url: sized(anyText(urlKit)),
  search: sized(anyText(searchKit)),
  color: anyText(colorKit),
  date: dateKit.draw,
  time: timeKit.draw,
  number: numberKit.draw,
  range: rangeKit.draw,
  boolean: checkboxKit.draw,
  radio: choosing(radioInput),
  checkboxes: choosing(checkboxesInput),
  select: choosing(selectInput),
  multiple: choosing(multipleInput),
  autocomplete: choosing(autocompleteInput),
  autocompletemultiple: choosing(autocompleteMultipleInput)
})

/** Text with a format of its own is text, and nobody can write a `Date` itself. */
const dates = { iso: "date", string: "string", Date: "unknown" } as const

/** The kind that draws a field when nobody gives one. */
const chosenOf = (kind: Kind | undefined, meta: FieldMeta | undefined): keyof Builtins => {
  if (meta === undefined) {
    const [row] = kind?.list?.rest ?? []
    return row !== undefined && kindOf(row).list === undefined && listedIn(kind) !== undefined ? "checkboxes" : "unknown"
  }
  if (meta.type === "string") return meta.format === "email" ? "email" : "string"
  if (meta.type === "select") return "radio"
  return meta.type === "date" ? dates[meta.encoded] : meta.type
}

const chosenFor = ({ kind, more }: Field) => {
  // SAFETY: `around` made it.
  const [, meta] = more as ReturnType<typeof around>
  return chosenOf(kind, meta)
}

/** The kind that draws the field at a path. Text with days in it isn't plain text, so nothing of an app takes it. */
export const chosenAt = (form: Spec, model: Model, path: string) => {
  const [place] = placesAt(form.ast, path, model.draft)
  const meta = metaAt(form, model, path)
  return meta?.type === "date" && meta.encoded !== "iso" ? "unknown" : chosenOf(place && kindOf(place), meta)
}

/** Whether one input can draw all of it. */
export const isDrawable = memoize((ast: AST.AST): boolean => chosenOf(kindOf(ast), metaOf(ast)) !== "unknown")

/** What a post has to say of these kinds, also when an app draws them itself. */
const marks = new Map<string, Mark>([["password", "secret"], ["time", "time"]])

/** The kits of an app: its own renderers, and the built-in ones for every other kind. */
export const kitsFor = (own: Readonly<Record<string, AnyRenderer>>) => {
  const drawn = new Map<string, Draw>(Object.entries(builtins()))
  for (const [kind, renderer] of Object.entries(own)) drawn.set(kind, drawnWhole(kind, renderer))
  const kitFor = (draw: Draw, mark?: Mark): Kit => ({
    ...(mark && { mark }),
    draw,
    keeps,
    wrap: wrapBeside,
    words: everyWord,
    brings,
    more: around,
    required: isNeeded
  })
  const kits = new Map([...drawn].map(([kind, draw]) => [kind, kitFor(draw, marks.get(kind))]))
  const chosen = kitFor((h, field) => drawn.get(chosenFor(field))!(h, field))
  /** `undefined` for a kind nobody registered. */
  return (kind: string | undefined): Kit | undefined => kind === undefined ? chosen : kits.get(kind)
}
