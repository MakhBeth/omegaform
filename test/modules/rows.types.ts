// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import type * as Form from "../../src/Form.ts"
import * as Rows from "../../src/Rows.ts"
import { make } from "./forms.ts"

const Address = Schema.Struct({ city: Schema.String })
const Pet = Schema.Union([
  Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
  Schema.TaggedStruct("Dog", { home: Schema.NullOr(Address) })
])
const TeamForm = make("TeamForm", Schema.Struct({
  address: Address,
  second: Schema.NullOr(Address),
  third: Schema.optionalKey(Address),
  fourth: Schema.UndefinedOr(Address),
  people: Schema.Array(Schema.Struct({ home: Schema.NullOr(Address) })),
  maybe: Schema.NullOr(Schema.Array(Address)),
  nick: Schema.NullOr(Schema.String),
  day: Schema.NullOr(Schema.Date),
  pet: Schema.NullOr(Pet),
  owned: Pet,
  any: Schema.Any
}))

type ViewOf<F> = F extends Form.Form<infer Name, infer T, infer E> ? Form.View<Name, T, E> : never
declare const form: ViewOf<typeof TeamForm>
declare const index: number

export const optional = () => {
  Rows.optional(form, "second")
  Rows.optional(form)("third")
  Rows.optional("fourth")(form)
  Rows.optional(form, `people.${index}.home`)
  Rows.optional(form, "owned.home")

  // @ts-expect-error always there
  Rows.optional(form, "address")
  // @ts-expect-error a list, for `Rows.make`
  Rows.optional(form, "maybe")
  // @ts-expect-error a text
  Rows.optional(form, "nick")
  // @ts-expect-error a date
  Rows.optional(form, "day")
  // @ts-expect-error a union, for `Input.branch`
  Rows.optional(form, "pet")
  // @ts-expect-error anything
  Rows.optional(form, "any")
  // @ts-expect-error no such field
  Rows.optional("nope")(form)
  // @ts-expect-error only the form in its view has them
  Rows.optional(TeamForm, "second")
}
