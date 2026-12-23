// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const User = Schema.Struct({
  name: Schema.String,
  bio: Schema.String,
  score: Schema.Number,
  maybe: Schema.optional(Schema.NullOr(Schema.Number)),
  small: Schema.Literals([1, 2, 3]),
  secret: Schema.Redacted(Schema.String),
  either: Schema.Union([Schema.String, Schema.Number]),
  box: Schema.Struct({ score: Schema.Number }),
  born: Schema.DateFromString,
  maybeBorn: Schema.NullOr(Schema.DateFromString),
  day: Schema.Date
})

const { renderer } = OmegaForm
const boxed = renderer<{ readonly score: number }>((h, f) => f.wrap(h.span(String(f.value?.score))))
// oxlint-disable-next-line typescript/no-explicit-any
const untyped = renderer<any>((h) => h.span(""))
const form = OmegaForm.init({ inputs: { rating, boxed, untyped } })
const Form = form.make("UserForm", User)

const stored = { trans: () => "", inputs: { rating } }
const text = renderer<string>((h) => h.span(""))
const keeping = { string: text }
const overriding = { string: rating }
const wrong = { inputs: { email: rating } }

declare const maybeRating: { readonly kind?: "rating" }
declare const maybeInputs: boolean
declare const maybeOverride: { readonly string?: typeof text }
declare const nameOrBio: "name" | "bio"
declare const nameOrScore: "name" | "score"
declare const scoreOrMaybe: "score" | "maybe"
declare const textOrRating: "textarea" | "rating"
declare const textOrEmail: "textarea" | "email"

export const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Form.Input(h, "score", { kind: "rating" }),
      Form.Input(h, "maybe", { kind: "rating" }),
      Form.Input(h, "secret"),
      Form.Input(h, "name", { kind: "textarea" }),
      Form.Input(h, nameOrBio, { kind: "email" }),
      Form.Input(h, "bio", { kind: "textarea", attrs: { rows: "4", wrap: "soft" } }),
      // @ts-expect-error only on a textarea
      Form.Input(h, "bio", { attrs: { rows: "4" } }),
      // @ts-expect-error only on a textarea
      Form.Input(h, "bio", { kind: "email", attrs: { rows: "4" } }),
      // @ts-expect-error only on a textarea, which an email is not
      Form.Input(h, "bio", { kind: textOrEmail, attrs: { rows: "4" } }),
      // @ts-expect-error rating writes numbers and name is a string
      Form.Input(h, "name", { kind: "rating" }),
      // @ts-expect-error a renderer of any fits no field
      Form.Input(h, "score", { kind: "untyped" }),
      // @ts-expect-error a path that may be a string
      Form.Input(h, nameOrScore, { kind: "rating" }),
      // @ts-expect-error neither kind alone fits a string or a number
      Form.Input(h, "either", { kind: textOrRating }),
      // @ts-expect-error the registry does not contain stars
      Form.Input(h, "score", { kind: "stars" }),
      // @ts-expect-error a renderer that writes any number on 1 | 2 | 3
      Form.Input(h, "small", { kind: "rating" }),
      Form.Input(h, "score"),
      Form.Input(h, "score", { min: 1, step: 0.5 }),
      Form.Input(h, "maybe", { max: 1 }),
      Form.Input(h, "score", { kind: "rating", max: 5 }),
      Form.Input(h, "score", { kind: "range", min: 0, max: 5 }),
      // @ts-expect-error a slider keeps numbers and name is a string
      Form.Input(h, "name", { kind: "range" }),
      // @ts-expect-error limits are only for numbers
      Form.Input(h, "name", { min: 1 }),
      // @ts-expect-error limits are only for numbers
      Form.Input(h, "name", { kind: "textarea", min: 1 }),
      Form.Input(h, nameOrScore),
      // @ts-expect-error limits are only for numbers, and the path may be a string
      Form.Input(h, nameOrScore, { min: 1 }),
      Form.Input(h, scoreOrMaybe, { min: 1 }),
      Form.Input(h, "small"),
      Form.Input(h, "born"),
      Form.Input(h, "maybeBorn"),
      Form.Input(h, "name", { kind: "date" }),
      Form.Input(h, "name", { kind: "time" }),
      // @ts-expect-error a time is written as text and score is a number
      Form.Input(h, "score", { kind: "time" }),
      // @ts-expect-error a time writes any text on 1 | 2 | 3
      Form.Input(h, "small", { kind: "time" }),
      // @ts-expect-error a date is written as text and score is a number
      Form.Input(h, "score", { kind: "date" }),
      // @ts-expect-error a date writes any text on 1 | 2 | 3
      Form.Input(h, "small", { kind: "date" }),
      // @ts-expect-error the draft of a Schema.Date holds a Date, not text
      Form.Input(h, "day", { kind: "date" }),
      // @ts-expect-error neither a string nor a number
      Form.Input(h, "either"),
      // @ts-expect-error only on a textarea
      Form.Input(h, "score", { attrs: { rows: "1" } }),
      // @ts-expect-error a kind that may be missing at runtime
      Form.Input(h, "score", maybeRating),
      // @ts-expect-error a struct, whose draft may lack fields
      Form.Input(h, "box", { kind: "boxed" }),
      // @ts-expect-error without inputs, only the built-ins
      OmegaForm.init().make("Bare", User).Input(h, "score", { kind: "rating" }),
      // Options kept in a variable still carry their registry.
      OmegaForm.init(stored).make("Stored", User).Input(h, "score", { kind: "rating" })
    )
})

export const cases = () => {
  // @ts-expect-error rating writes numbers
  renderer<number>((_h, f) => f.wrap(f.control(_h.input).on("input", () => f.change("3"))))
  // @ts-expect-error an override keeps the value of the built-in
  OmegaForm.init({ inputs: { email: renderer<number>((h) => h.span("")) } })
  // @ts-expect-error the number built-in keeps numbers
  OmegaForm.init({ inputs: { number: renderer<string>((h) => h.span("")) } })
  OmegaForm.init({
    inputs: {
      date: renderer<string>((h, f) => h.button.on("click", f.pendingDate({ day: "1", month: "", year: "" })))
    }
  })
  OmegaForm.init({
    inputs: { time: renderer<string>((h, f) => h.button.on("click", f.pendingTime("9:")).children(f.pendingText)) }
  })
  // @ts-expect-error the date built-in keeps text
  OmegaForm.init({ inputs: { date: renderer<number>((h) => h.span("")) } })
  // @ts-expect-error unknown is a built-in too
  OmegaForm.init({ inputs: { unknown: renderer<number>((h) => h.span("")) } })
  // @ts-expect-error a registry named but not passed
  OmegaForm.init<{ readonly rating: typeof rating }>()
  // @ts-expect-error a registry that may be missing at runtime
  OmegaForm.init({ inputs: maybeInputs ? { rating } : undefined })
  // @ts-expect-error a renderer of any keeps no value
  OmegaForm.init({ inputs: { string: untyped } })
  // @ts-expect-error one of the two registries has a wrong override
  OmegaForm.init({ inputs: maybeInputs ? overriding : stored.inputs })
  // @ts-expect-error one of the two overrides is of any
  OmegaForm.init({ inputs: maybeInputs ? { string: untyped } : { string: text } })
  // @ts-expect-error an override that may be missing at runtime
  OmegaForm.init({ inputs: maybeOverride })
  OmegaForm.init({ inputs: maybeInputs ? keeping : stored.inputs })
  // Options kept in a variable still check their overrides.
  // @ts-expect-error an override keeps the value of the built-in
  OmegaForm.init(wrong)
}
