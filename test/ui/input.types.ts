// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const User = Schema.Struct({
  name: Schema.String,
  nick: Schema.NullOr(Schema.String),
  age: Schema.Finite,
  country: Schema.Literals(["IT", "DE"]),
  any: Schema.Any,
  address: Schema.Struct({ city: Schema.String }),
  rows: Schema.Array(Schema.Struct({ text: Schema.String })),
  pair: Schema.Tuple([Schema.String, Schema.Struct({ n: Schema.String })])
})

const form = OmegaForm.init()
const Left = form.make("LeftForm", User)
const Right = form.make("RightForm", User)

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const ignore = { Submitted: () => undefined }

declare const index: number
declare const mixed: "name" | "country"
const stored = { id: "x" } as const

const LeftInLeft = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Left.Form(h, {
      onEmit: ignore,
      view: () =>
        h.div(
          Left.Input(h, "name", { label: "Full name", required: true, validateOnBlur: true }),
          Left.Input(h, "nick"),
          Left.Input(h, "address.city"),
          Left.Input(h, `rows.${index}.text`),
          Left.Input(h, "pair.1.n"),
          Left.Input(h, "name", { attrs: { autocomplete: "postal-code", placeholder: "e.g. 20121", class: "short" } }),
          Left.Input(h, "name", {
            attrs: { autocomplete: "shipping street-address", "data-test": "x", "aria-label": "Street" }
          }),
          Left.Input(h, "name", { attrs: { autocomplete: undefined } }),
          Left.Input(h, "name", {
            attrs: {
              type: "search",
              required: "",
              disabled: "",
              form: "other",
              "aria-describedby": "z",
              "aria-invalid": "false"
            }
          }),
          // @ts-expect-error no such token
          Left.Input(h, "name", { attrs: { autocomplete: "emial" } }),
          // @ts-expect-error no such keyboard
          Left.Input(h, "name", { attrs: { inputmode: "number" } }),
          // @ts-expect-error a misspelt name
          Left.Input(h, "name", { attrs: { autocompelte: "email" } }),
          // @ts-expect-error OmegaForm's own
          Left.Input(h, "name", { attrs: { id: "x" } }),
          // @ts-expect-error OmegaForm's own
          Left.Input(h, "name", { attrs: { name: "y" } }),
          // @ts-expect-error the draft is the value
          Left.Input(h, "name", { attrs: { value: "v" } }),
          // @ts-expect-error names are lowercase
          Left.Input(h, "name", { attrs: { DISABLED: "" } }),
          // @ts-expect-error the schema validates
          Left.Input(h, "name", { attrs: { maxlength: "3" } }),
          // @ts-expect-error no such type
          Left.Input(h, "name", { attrs: { type: "numbr" } }),
          // @ts-expect-error a misspelt ARIA name
          Left.Input(h, "name", { attrs: { "aria-labeledby": "z" } }),
          // @ts-expect-error not an ARIA value
          Left.Input(h, "name", { attrs: { "aria-invalid": "yes" } }),
          // @ts-expect-error only on a textarea
          Left.Input(h, "name", { attrs: { rows: "4" } }),
          // @ts-expect-error an id, from a variable too
          Left.Input(h, "name", { attrs: stored }),
          // @ts-expect-error a number
          Left.Input(h, "age"),
          // @ts-expect-error a select
          Left.Input(h, "country"),
          // @ts-expect-error a path that may be a select
          Left.Input(h, mixed),
          // @ts-expect-error anything at all
          Left.Input(h, "any"),
          // @ts-expect-error a struct
          Left.Input(h, "address"),
          // @ts-expect-error no such field
          Left.Input(h, "nope"),
          // @ts-expect-error rows are numbered
          Left.Input(h, "rows.first.text"),
          // @ts-expect-error the field of another row of the tuple
          Left.Input(h, "pair.0.n")
        )
    })
})

const Alone = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(Left.Input(h, "name"))
})

const LeftInRight = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Right.Form(h, { onEmit: ignore, view: () => h.div(Left.Input(h, "name")) })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void

export const cases = () => {
  run(HtmlPlay.make(LeftInLeft, {}))
  // The missing Form is the point of the two cases below: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error an Input cannot mount without a Form above it
  run(HtmlPlay.make(Alone, {}))
  // @ts-expect-error nor inside the Form of another schema
  run(HtmlPlay.make(LeftInRight, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}
