// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Person = Schema.Struct({
  name: Schema.String,
  age: Schema.Finite,
  nick: Schema.NullOr(Schema.String),
  born: Schema.DateFromString,
  tags: Schema.Array(Schema.String),
  people: Schema.Array(Schema.Struct({ name: Schema.String, age: Schema.Finite })),
  pet: Schema.Union([
    Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
    Schema.TaggedStruct("Dog", { breed: Schema.String })
  ])
})

const { Form, write } = OmegaForm.init().make("PersonForm", Person)
const One = OmegaForm.init().make("OneForm", Schema.Struct({ name: Schema.String }))

const Message = UiSchema.TaggedEnum({ Clicked: {} })
const Writer = Html.component({ name: "Writer", model: Schema.Null, message: Message }).make({
  init: () => null,
  update: ($) => $.send(Form, write("name", "Ada")),
  view: (h) => h.p()
})

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const Inside = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Form(h, {
      view: ({ array, root }) => {
        for (const row of array("people").rows) write(`${row.path}.name`, "Ada")
        return h.div(root(h.form), Writer(h, {}))
      }
    })
})
const Outside = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(Writer(h, {}), Form(h, { view: ({ root }) => root(h.form) }))
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void

export const cases = () => {
  write("name", "Ada")
  write("nick", null)
  write("born", "2026-03-27")
  write("tags", ["a"])
  write("people.0.name", "Ada")
  write("people", [{ name: "Ada" }])
  write("pet._tag", "Cat")
  write("pet", { _tag: "Dog" })
  One.write("name", "Ada")
  // @ts-expect-error unknown path in a form with one field
  One.write("nope", "Ada")
  // @ts-expect-error a number is not text, with one field too
  One.write("name", 3)
  // @ts-expect-error unknown path
  write("nope", "Ada")
  // @ts-expect-error a number is not text
  write("name", 3)
  // @ts-expect-error the schema doesn't take null
  write("name", null)
  // @ts-expect-error the encoded value, not the decoded one
  write("born", new Date(0))
  // @ts-expect-error the wrong type inside a row
  write("people", [{ name: 3 }])
  // @ts-expect-error no such branch
  write("pet._tag", "Bird")

  run(HtmlPlay.make(Inside, {}))
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error no form above the one that writes
  run(HtmlPlay.make(Outside, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}
