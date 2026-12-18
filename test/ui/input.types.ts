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

const { make } = OmegaForm.init()
const Left = make("LeftForm", User)
const Right = make("RightForm", User)

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const ignore = { Submitted: () => undefined }

declare const index: number
declare const mixed: "name" | "country"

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
