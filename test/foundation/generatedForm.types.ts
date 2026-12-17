// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import { makeForm } from "./generatedForm.ts"

const Left = makeForm("LeftForm", Schema.Struct({ name: Schema.String }))
const Right = makeForm("RightForm", Schema.Struct({ city: Schema.String }))

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const ignore = { Submitted: () => undefined as never }

const LeftInLeft = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Left.Form(h, { onEmit: ignore, view: () => Left.Input(h, { props: { path: "name" } }) })
})

const LeftInRight = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Right.Form(h, { onEmit: ignore, view: () => Left.Input(h, { props: { path: "name" } }) })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void

export const cases = () => {
  run(HtmlPlay.make(LeftInLeft, {}))
  // The missing Form is the point of the two cases below: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error an Input cannot mount without a Form above it
  run(HtmlPlay.make(Left.Input, { path: "name" }))
  // @ts-expect-error nor inside the Form of another schema
  run(HtmlPlay.make(LeftInRight, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}
