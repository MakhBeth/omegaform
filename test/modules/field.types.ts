// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import * as Field from "../../src/Field.ts"
import type * as Form from "../../src/Form.ts"
import { make } from "./forms.ts"

const Pet = Schema.Union([
  Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
  Schema.TaggedStruct("Dog", { breed: Schema.String })
])
const OwnerForm = make("OwnerForm", Schema.Struct({
  name: Schema.String,
  age: Schema.Finite,
  pet: Pet,
  others: Schema.Array(Schema.NullOr(Pet))
}))

type ViewOf<F> = F extends Form.Form<infer Name, infer T, infer E> ? Form.View<Name, T, E> : never
declare const form: ViewOf<typeof OwnerForm>
declare const index: number

export const parts = () => {
  const name: Field.FieldPart = Field.make(form, "name")
  Field.make(form)("name", { validateOnBlur: true })
  Field.make("name")(form)
  // @ts-expect-error a number
  Field.make(form, "age")
  // @ts-expect-error no such field
  Field.make(form)("nope")
  // @ts-expect-error no such field
  Field.make("nope")(form)
  // @ts-expect-error only the form in its view has them
  Field.make(OwnerForm, "name")
  return name
}

export const tag = () => {
  const pet: { readonly _tag: "Cat" } | { readonly _tag: "Dog" } | null = Field.tag(form, "pet")
  Field.tag(form, `others.${index}`)
  // @ts-expect-error not a union
  Field.tag(form, "name")
  // @ts-expect-error the form itself isn't a union
  const whole: { readonly _tag: string } = Field.tag(form)
  return [pet, whole]
}
