import { assert, describe, it } from "@effect/vitest"
import { pipe, Result, Schema } from "effect"
import * as Draft from "../../src/Draft.ts"
import * as Messages from "../../src/Messages.ts"

const Supplier = Schema.Struct({
  name: Schema.NonEmptyString,
  nick: Schema.NullOr(Schema.String),
  age: Schema.FiniteFromString,
  contacts: Schema.Array(Schema.Struct({ name: Schema.String.check(Schema.isMinLength(2)) }))
})

const draft = Draft.make(Supplier, { name: "Ada", age: "36" })

describe("Draft", () => {
  it("starts from initial and the schema, and never changes", () => {
    const edited = Draft.set(draft, "name", "Grace")
    assert.deepStrictEqual(Draft.values(draft), { name: "Ada", nick: null, age: "36", contacts: [] })
    assert.strictEqual(Draft.get(edited, "name"), "Grace")
    assert.isFalse(Draft.isDirty(draft))
    assert.isTrue(Draft.isDirty(edited))
    assert.isFalse(Draft.isDirty(Draft.set(edited, "name", "Ada")))
  })

  it("empties a field in the way of the schema", () => {
    const emptied = pipe(draft, Draft.set("nick", "A."), Draft.set("nick", undefined), Draft.set("name", null))
    assert.isNull(Draft.get(emptied, "nick"))
    assert.strictEqual(Draft.get(emptied, "name"), "")
  })

  it("adds and takes out rows", () => {
    const two = draft.pipe(Draft.addRow("contacts"), (self) => Draft.addRow(self, "contacts", { name: "Bob" }))
    assert.deepStrictEqual(Draft.get(two, "contacts"), [{ name: "" }, { name: "Bob" }])
    assert.deepStrictEqual(Draft.get(Draft.removeRow(two, "contacts", 0), "contacts"), [{ name: "Bob" }])
    assert.deepStrictEqual(Draft.get(two.pipe(Draft.removeRow("contacts", 1)), "contacts"), [{ name: "" }])
  })

  it("goes back to the start, or to what the schema gives", () => {
    const edited = Draft.set(draft, "name", "Grace")
    assert.strictEqual(pipe(Draft.reset(edited), Draft.get("name")), "Ada")
    assert.strictEqual(pipe(Draft.clear(edited), Draft.get("name")), "")
  })

  it("decodes, or says what is wrong and where", () => {
    assert.deepStrictEqual(Draft.check(draft), Result.succeed({ name: "Ada", nick: null, age: 36, contacts: [] }))
    const wrong = Draft.check(Draft.addRow(Draft.set(draft, "name", ""), "contacts", { name: "B" }))
    assert.deepStrictEqual(Result.isFailure(wrong) ? wrong.failure : [], [
      { path: "name", key: "validation.empty" },
      { path: "contacts.0.name", key: "validation.string.minLength", params: { minLength: 2 } }
    ])
  })
})

describe("Messages", () => {
  const short: Draft.Issue = { path: "name", key: "validation.string.minLength", params: { minLength: 2 } }
  const empty: Draft.Issue = { path: "name", key: "validation.empty" }
  const italian = Messages.make({ "validation.string.minLength": ({ minLength }) => `Almeno ${minLength} caratteri` })

  it("say an issue, the first ones that have a text for it", () => {
    const messages = Messages.orElse(italian, Messages.english)
    assert.strictEqual(Messages.format(messages, short), "Almeno 2 caratteri")
    assert.strictEqual(pipe(messages, Messages.format(empty)), "Enter a value")
    assert.strictEqual(Messages.english.pipe(Messages.orElse(italian), Messages.format(short)), "Enter at least 2 characters")
  })

  it("show the key when nobody has a text", () => {
    assert.strictEqual(Messages.format(italian, empty), "validation.empty")
    assert.strictEqual(Messages.format(Messages.make(() => undefined), empty), "validation.empty")
  })

  it("take the text of the schema, unless they have one for its key", () => {
    const own: Draft.Issue = { path: "name", message: "Taken", key: "supplier.errors.taken" }
    assert.strictEqual(Messages.format(Messages.english, own), "Taken")
    assert.strictEqual(Messages.format(Messages.make({ "supplier.errors.taken": "Già preso" }), own), "Già preso")
  })
})
