// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import * as AutoGen from "../../src/AutoGen.ts"
import * as Input from "../../src/Input.ts"
import { make } from "./forms.ts"

const TeamForm = make("TeamForm", Schema.Struct({
  title: Schema.String,
  size: Schema.Finite,
  tier: Schema.Literals(["Standard", "Priority"]),
  tags: Schema.Array(Schema.Literals(["a", "b"])),
  people: Schema.Array(Schema.Struct({ name: Schema.String, age: Schema.Finite }))
}))
const { fields, input } = AutoGen.withInputs({
  text: Input.make<string>((h) => h.span("")),
  number: Input.range,
  radio: Input.select,
  checkboxes: Input.withDefaults(Input.multiple, { hint: "All that fit" })
})

export const options = () => {
  AutoGen.fields(TeamForm)
  fields(TeamForm, {
    pick: ["title", "people"],
    omit: ["people.age"],
    order: ["people.name"],
    labelMap: { "people.name": "Full name" },
    draw: { title: (path) => Input.textarea(TeamForm, path), "people.name": () => [null, "text"] }
  })
  // @ts-expect-error no such field
  AutoGen.fields(TeamForm, { pick: ["nope"] })
  // @ts-expect-error a name has no row
  AutoGen.fields(TeamForm, { omit: ["people.0.name"] })
  // @ts-expect-error a number on text
  AutoGen.fields(TeamForm, { draw: { title: (path) => Input.number(TeamForm, path) } })
}

export const one = () => {
  AutoGen.input(TeamForm, "title", { label: "Name" })
  AutoGen.input(TeamForm)("size", { min: 1 })
  AutoGen.input("tier")(TeamForm)
  input(TeamForm, "tags")
  Input.withDefaults(AutoGen.input(TeamForm), { hint: "Short" })("title")
  // @ts-expect-error a list, for `AutoGen.fields`
  AutoGen.input(TeamForm, "people")
  // @ts-expect-error a text has no limits
  AutoGen.input(TeamForm, "title", { min: 1 })
  // @ts-expect-error no such field
  AutoGen.input("nope")(TeamForm)
}

export const others = () => {
  // @ts-expect-error a number for text
  AutoGen.withInputs({ text: Input.number })
  // @ts-expect-error one of a list, where there are several
  AutoGen.withInputs({ checkboxes: Input.select })
  // @ts-expect-error no such input
  AutoGen.withInputs({ nope: Input.text })
}
