// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const User = Schema.Struct({
  name: Schema.String,
  bio: Schema.String,
  score: Schema.Number,
  agreed: Schema.Boolean
})

const { renderer } = OmegaForm
const text = renderer<string>((h) => h.span(""))
const yesNo = renderer<boolean>((h) => h.span(""))

const Bare = OmegaForm.make("Bare", User)

const rated = OmegaForm.init({ inputs: { rating } })
const Rated = rated.make("Rated", User)

const both = rated.extend({ inputs: { yesNo } })
const Both = both.make("Both", User)

// Without `inputs`, the ones of the base stay.
const Labelled = both.extend({ classes: { label: "a" } }).make("Labelled", User)

// The same name, now for text.
const Replaced = both.extend({ inputs: { rating: text } }).make("Replaced", User)

declare const maybe: boolean
const Either = both.extend({ inputs: maybe ? { rating: text } : { other: text } }).make("Either", User)

export const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Bare.Input(h, "bio", { kind: "textarea", attrs: { rows: "4" } }),
      // @ts-expect-error without inputs, only the built-ins
      Bare.Input(h, "score", { kind: "rating" }),

      Rated.Input(h, "score", { kind: "rating" }),
      // @ts-expect-error rating writes numbers and name is a string
      Rated.Input(h, "name", { kind: "rating" }),
      // @ts-expect-error extending a base doesn't change it
      Rated.Input(h, "agreed", { kind: "yesNo" }),

      Both.Input(h, "score", { kind: "rating" }),
      Both.Input(h, "agreed", { kind: "yesNo" }),
      Both.Input(h, "bio", { kind: "textarea", attrs: { rows: "4" } }),
      // @ts-expect-error rating, from the first base, writes numbers and name is a string
      Both.Input(h, "name", { kind: "rating" }),
      // @ts-expect-error yesNo, from the second base, writes booleans and score is a number
      Both.Input(h, "score", { kind: "yesNo" }),
      // @ts-expect-error no base has stars
      Both.Input(h, "score", { kind: "stars" }),
      // @ts-expect-error no such field
      Both.Input(h, "surname", { kind: "rating" }),

      Labelled.Input(h, "score", { kind: "rating" }),
      Labelled.Input(h, "agreed", { kind: "yesNo" }),
      // @ts-expect-error rating still writes numbers
      Labelled.Input(h, "name", { kind: "rating" }),

      Replaced.Input(h, "name", { kind: "rating" }),
      // @ts-expect-error rating now writes text and score is a number
      Replaced.Input(h, "score", { kind: "rating" }),

      Either.Input(h, "agreed", { kind: "yesNo" }),
      // @ts-expect-error rating may write text or numbers
      Either.Input(h, "score", { kind: "rating" }),
      // @ts-expect-error rating may write text or numbers
      Either.Input(h, "name", { kind: "rating" })
    )
})

export const cases = () => {
  // @ts-expect-error an override keeps the value of the built-in
  OmegaForm.init({ inputs: { email: rating } })
  // @ts-expect-error also in a base that extends another
  both.extend({ inputs: { email: rating } })
  // @ts-expect-error also when the base has overridden it
  OmegaForm.init({ inputs: { email: text } }).extend({ inputs: { email: rating } })
  // @ts-expect-error a registry that may be missing at runtime
  both.extend({ inputs: maybe ? { rating } : undefined })
  // @ts-expect-error no such key
  both.extend({ classes: { labels: "a" } })
  rated.extend({ trans: { "form.optional": "opzionale" } })
  // @ts-expect-error no such message
  rated.extend({ trans: { "form.optionl": "opzionale" } })
}
