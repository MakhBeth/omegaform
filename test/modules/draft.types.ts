// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { pipe, Schema } from "effect"
import * as Draft from "../../src/Draft.ts"

const draft = Draft.make(Schema.Struct({
  name: Schema.String,
  age: Schema.FiniteFromString,
  size: Schema.Finite,
  contacts: Schema.Array(Schema.Struct({ name: Schema.String })),
  pair: Schema.Tuple([Schema.String, Schema.String])
}))

export const typed = () => {
  Draft.set(draft, "age", "3")
  Draft.set(draft, "contacts.0.name", undefined)
  pipe(draft, Draft.set("size", 3), Draft.set("name", null), Draft.addRow("contacts"), Draft.removeRow("contacts", 0))
  const name: string | undefined = Draft.get(draft, "name")
  // One call around another keeps the types.
  const nested = Draft.set(Draft.removeRow(Draft.addRow(draft, "contacts"), "contacts", 0), "name", "x")
  const row: string | undefined = Draft.get(Draft.set(nested, "contacts.0.name", "y"), "contacts.0.name")
  const later: string | undefined = pipe(draft, Draft.get("contacts.0.name"))

  // @ts-expect-error no such field
  Draft.get(draft, "nope")
  // @ts-expect-error no such field, given first
  pipe(draft, Draft.get("nope"))
  // @ts-expect-error the encoded value is a text
  Draft.set(draft, "age", 3)
  // @ts-expect-error not a list, around another call
  Draft.removeRow(Draft.reset(draft), "name", 0)
  // @ts-expect-error a number, given first
  pipe(draft, Draft.set("size", "3"))
  // @ts-expect-error not a list
  Draft.addRow(draft, "name")
  // @ts-expect-error a tuple can't grow
  pipe(draft, Draft.addRow("pair"))
  // @ts-expect-error a row of another shape
  Draft.addRow(draft, "contacts", { nme: "x" })
  return [name, row, later]
}
