// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"

const Supplier = Schema.Struct({
  name: Schema.String,
  nick: Schema.NullOr(Schema.String),
  age: Schema.Finite,
  tier: Schema.Literals(["Standard", "Priority"]),
  score: Schema.Number,
  address: Schema.Struct({ city: Schema.String }),
  contacts: Schema.Array(Schema.Struct({ name: Schema.String }))
})

const SupplierForm = Form.make("SupplierForm", Supplier)
const OtherForm = Form.make("OtherForm", Schema.Struct({ email: Schema.String, age: Schema.String }))

const rating = Input.make<number>((h) => h.span(""))
const text = Input.text(SupplierForm)
const number = Input.number(SupplierForm)
const select = Input.select(SupplierForm)
const score = rating(SupplierForm)
const email = Input.email("email", { label: "E-mail" })

declare const index: number

export const bound = () => {
  text("name")
  text("nick", { label: "Nickname" })
  text("address.city")
  text(`contacts.${index}.name`)
  number("age", { min: 1 })
  select("tier")
  select("tier", { options: [{ value: "Priority", label: "Priority" }] })
  select("name", { options: [{ value: "x", label: "X" }] })
  score("score")

  // @ts-expect-error no such field
  text("nope")
  // @ts-expect-error a number
  text("age")
  // @ts-expect-error a struct
  text("address")
  // @ts-expect-error rows are numbered
  text("contacts.first.name")
  // @ts-expect-error a text
  number("name")
  // @ts-expect-error a text input has no limits
  text("name", { min: 1 })
  // @ts-expect-error a misspelt attribute
  text("name", { attrs: { autocompelte: "email" } })
  // @ts-expect-error not among the values
  select("tier", { options: [{ value: "Gold", label: "Gold" }] })
  // @ts-expect-error a text without options
  select("name")
  // @ts-expect-error a text
  score("name")
}

export const direct = () => {
  Input.text(SupplierForm, "name")
  Input.text(SupplierForm, `contacts.${index}.name`, { hint: "First and last" })
  Input.number(SupplierForm, "age", { min: 1 })
  Input.textarea(SupplierForm, "name", { attrs: { rows: "4" } })
  rating(SupplierForm, "score")

  // @ts-expect-error no such field
  Input.text(SupplierForm, "nope")
  // @ts-expect-error a number
  Input.text(SupplierForm, "age")
  // @ts-expect-error a text input has no limits
  Input.text(SupplierForm, "name", { min: 1 })
  // @ts-expect-error only on a textarea
  Input.text(SupplierForm, "name", { attrs: { rows: "4" } })
  // @ts-expect-error a text
  rating(SupplierForm, "name")
}

export const fieldFirst = () => {
  email(OtherForm)
  Input.text("name")(SupplierForm)
  Input.select("tier", { options: [{ value: "Priority", label: "Priority" }] })(SupplierForm)

  // @ts-expect-error this form has no such field
  email(SupplierForm)
  // @ts-expect-error a number in this form
  Input.text("age")(SupplierForm)
  Input.text("age")(OtherForm)
  // @ts-expect-error not among the values
  Input.select("tier", { options: [{ value: "Gold", label: "Gold" }] })(SupplierForm)
}

export const defaults = () => {
  const required = Input.withDefaults(text, { required: true })
  required("name")
  // @ts-expect-error as strict as before
  required("nope")
  // @ts-expect-error a number, as before
  required("age")
  Input.withDefaults(required, { attrs: { class: "wide" } })("name")
  text.pipe(Input.withDefaults({ required: true }))("name")
  // @ts-expect-error as strict in a pipe
  text.pipe(Input.withDefaults({ required: true }))("nope")
  Input.withDefaults(number, { min: 1 })("age")
  Input.withDefaults(Input.text(SupplierForm), { required: true })("name")
  // @ts-expect-error as strict when both are one expression
  Input.withDefaults(Input.text(SupplierForm), { required: true })("nope")
  // @ts-expect-error and with its defaults
  Input.withDefaults(Input.text(SupplierForm), { min: 1 })
  number.pipe(Input.withDefaults({ min: 1 }))("age")
  Input.withDefaults(score, { hint: "From 1 to 5" })("score")
  Input.withDefaults(select, { hint: "One of them" })("tier")

  const wide = Input.withDefaults(Input.text, { attrs: { class: "wide" } })
  wide(SupplierForm)("name")
  wide(SupplierForm, "name")
  wide("name")(SupplierForm)
  // @ts-expect-error as strict before it has a form
  wide(SupplierForm)("age")

  // @ts-expect-error a text input has no limits
  Input.text(SupplierForm, { min: 1 })
  // @ts-expect-error also not later
  Input.withDefaults(text, { min: 1 })
  // @ts-expect-error also not in a pipe
  text.pipe(Input.withDefaults({ min: 1 }))
  // @ts-expect-error a misspelt option, next to a right one
  text.pipe(Input.withDefaults({ required: true, hnt: "x" }))
  // @ts-expect-error a label belongs to one field
  Input.text(SupplierForm, { label: "Name" })
}

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const

const Inside = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    SupplierForm(h, { view: (form) => form.root(h.form).children(text("name"), Input.text(form, "name"), Input.text(form)("name")) })
})

const Alone = Html.component(page).make({ init: () => null, update: ($) => $.model, view: (h) => h.div(text("name")) })

const InOther = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => OtherForm(h, { view: ({ root }) => root(h.form).children(text("name")) })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void

export const mounted = () => {
  run(HtmlPlay.make(Inside, {}))
  // The missing form is the point of the two cases below: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error a bound input needs its form above it
  run(HtmlPlay.make(Alone, {}))
  // @ts-expect-error and not another one
  run(HtmlPlay.make(InOther, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type Names<Kind extends string> = `${Kind}${0 | 1}${Digit}${Digit}`
declare const thousand:
  & Readonly<Record<Names<"text">, typeof Schema.String>>
  & Readonly<Record<Names<"number">, typeof Schema.Finite>>
  & Readonly<Record<Names<"flag">, typeof Schema.Boolean>>
  & Readonly<Record<Names<"name">, typeof Schema.String>>
  & Readonly<Record<Names<"size">, typeof Schema.Finite>>

/** On this many fields a type that reads every path stops TypeScript (TS2589). */
export const large = () => {
  const Thousand = Form.make("Thousand", Schema.Struct(thousand))
  const text = Input.text(Thousand)
  text("text000")
  Input.number(Thousand, "number000", { min: 1 })
  Input.text("name199")(Thousand)
  Input.withDefaults(text, { required: true })("text100")
  // @ts-expect-error a number
  text("size000")
}

const Dated = Form.make(
  "Dated",
  Schema.Struct({
    name: Schema.String,
    day: Schema.DateFromString,
    maybe: Schema.optional(Schema.NullOr(Schema.DateFromString)),
    at: Schema.DateTimeUtcFromString,
    link: Schema.URLFromString,
    visits: Schema.Array(Schema.Struct({ on: Schema.DateFromString }))
  })
)
// An input of your own may know its days.
const calendar = Input.make<string>((h) => h.span(""))

export const dates = () => {
  const text = Input.text(Dated)
  text("name")
  text("link")
  calendar(Dated, "day")
  // @ts-expect-error a date isn't plain text
  text("day")
  // @ts-expect-error a date, when there is one
  text("maybe")
  // @ts-expect-error a moment
  Input.text(Dated, "at")
  // @ts-expect-error in a row too
  Input.email(Dated, `visits.${index}.on`)
  // @ts-expect-error a date in this form
  Input.text("day")(Dated)
  // @ts-expect-error with other defaults too
  Input.withDefaults(text, { required: true })("day")
}
