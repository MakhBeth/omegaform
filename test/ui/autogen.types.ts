// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Team = OmegaForm.init().make(
  "TeamForm",
  Schema.Struct({
    title: Schema.String,
    people: Schema.Array(Schema.Struct({ name: Schema.String, age: Schema.Finite }))
  })
)

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const

class Search extends Command.Service<Search>()("Search", { success: Schema.Void }) {}

const Clicked = UiSchema.TaggedEnum({ Clicked: {}, Found: {} })
const Lookup = Html.component({ name: "Lookup", model: Schema.Null, message: Clicked }).make({
  init: () => null,
  update: { Clicked: ($) => $.run(Search.make().pipe(Command.map(() => Clicked.Found()))), Found: ($) => $.model },
  view: (h) => h.button.on("click", Clicked.Clicked()).children("Search")
})

const Options = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Team.Form(h, {
      view: () =>
        h.div(
          Team.AutoGen(h),
          Team.AutoGen(h, {
            pick: ["title", "people"],
            omit: ["people.age"],
            order: ["people.name"],
            labelMap: { "people.name": "Full name" },
            draw: {
              title: (path) => Team.Input(h, path, { kind: "textarea" }),
              "people.name": (path) => [Team.Input(h, path), null, "text"],
              people: () => null
            }
          }),
          // @ts-expect-error no such field
          Team.AutoGen(h, { pick: ["nope"] }),
          // @ts-expect-error no such field
          Team.AutoGen(h, { omit: ["nope"] }),
          // @ts-expect-error no such field
          Team.AutoGen(h, { order: ["people.nope"] }),
          // @ts-expect-error no such field
          Team.AutoGen(h, { labelMap: { nope: "Nope" } }),
          // @ts-expect-error no such field
          Team.AutoGen(h, { draw: { nope: () => null } }),
          // @ts-expect-error a name has no row
          Team.AutoGen(h, { omit: ["people.0.name"] }),
          // @ts-expect-error a number on text
          Team.AutoGen(h, { draw: { title: (path) => Team.Input(h, path, { kind: "number" }) } })
        )
    })
})

const Searching = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Team.Form(h, {
      view: () =>
        h.div(Team.AutoGen(h, { draw: { title: (path) => Team.Input(h, path), "people.age": () => Lookup(h, {}) } }))
    })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void
declare const runWithSearch: <A, E>(
  effect: Effect.Effect<A, E, TestServices | Search>
) => void

export const cases = () => {
  run(HtmlPlay.make(Options, {}))
  runWithSearch(HtmlPlay.make(Searching, {}))
  // The missing layer is the point: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error a component in `draw` brings what it needs
  run(HtmlPlay.make(Searching, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}
