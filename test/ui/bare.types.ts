// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const Fields = Schema.Struct({
  name: Schema.String,
  score: Schema.Number,
  agreed: Schema.Boolean,
  size: Schema.Literals(["S", "M"]),
  answer: Schema.Literals([true, false]),
  topics: Schema.Array(Schema.Literals(["a", "b"])),
  born: Schema.DateFromString
})

const { bare, renderer } = OmegaForm
const Bare = bare.make("Bare", Fields)

const number = renderer<number>((h) => h.span(""))
const boolean = renderer<boolean>((h) => h.span(""))
const radio = renderer<OmegaForm.Choice>((h) => h.span(""))
const checkboxes = renderer<ReadonlyArray<OmegaForm.Choice>>((h) => h.span(""))

export const { AutoGen } = OmegaForm.make("Full", Fields)
// @ts-expect-error it would bring the other inputs
export const { AutoGen: none } = Bare

const some = bare.extend({ inputs: { number } }).extend({ classes: { label: "a" } })
const Some = some.make("Some", Fields)
const Most = some.extend({ inputs: { boolean, checkboxes, radio, rating } }).make("Most", Fields)

// @ts-expect-error extending doesn't bring it back
export const { AutoGen: still } = Some

export const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Bare.Input(h, "name"),
      Bare.Input(h, "name", { kind: "textarea", attrs: { rows: "4" } }),
      Bare.Input(h, "born"),
      // @ts-expect-error no input for numbers
      Bare.Input(h, "score"),
      // @ts-expect-error no input for yes or no
      Bare.Input(h, "agreed"),
      // @ts-expect-error no input for a choice
      Bare.Input(h, "size"),
      // @ts-expect-error no input for a choice given here either
      Bare.Input(h, "name", { options: [{ value: "a", label: "A" }], kind: "radio" }),
      // @ts-expect-error no input for several choices
      Bare.Input(h, "topics"),
      // @ts-expect-error the built-in number isn't there
      Bare.Input(h, "score", { kind: "number" }),

      Some.Input(h, "score"),
      Some.Input(h, "score", { min: 1 }),
      // @ts-expect-error still no input for yes or no
      Some.Input(h, "agreed"),

      Most.Input(h, "score"),
      Most.Input(h, "score", { kind: "rating" }),
      Most.Input(h, "agreed"),
      Most.Input(h, "size"),
      Most.Input(h, "topics")
    )
})

export const cases = () => {
  // @ts-expect-error a name of a built-in still asks for its value, also when the built-in isn't there
  bare.extend({ inputs: { number: renderer<string>((h) => h.span("")) } })
}
