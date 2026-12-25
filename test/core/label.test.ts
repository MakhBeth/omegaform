import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { fieldLabel, typeLabel } from "../../src/core/label.ts"
import { describe as describeSchema, lookup } from "../../src/core/meta.ts"
import type { Trans } from "../../src/core/validate.ts"

const translations = (texts: Readonly<Record<string, string>>): Trans => (key) => texts[key]

const Users = Schema.Struct({
  users: Schema.Array(Schema.Struct({ name: Schema.String.annotate({ title: "Full name" }) }))
})
const nameNode = lookup(describeSchema(Users), "users.0.name")

const everyText = translations({
  "user.fields.users.name": "From the namespace",
  "general.fields.users.name": "From general"
})

describe("field labels", () => {
  it("take the label given first", () => {
    const label = fieldLabel({ path: "users.0.name", node: nameNode, label: "Given", trans: everyText, i18nNamespace: "user" })
    assert.strictEqual(label, "Given")
  })

  it("then the translation in the form's namespace, without row indices", () => {
    const label = fieldLabel({ path: "users.0.name", node: nameNode, trans: everyText, i18nNamespace: "user" })
    assert.strictEqual(label, "From the namespace")
  })

  it("then the general translation", () => {
    assert.strictEqual(fieldLabel({ path: "users.3.name", node: nameNode, trans: everyText }), "From general")
    const onlyGeneral = translations({ "general.fields.users.name": "From general" })
    assert.strictEqual(
      fieldLabel({ path: "users.3.name", node: nameNode, trans: onlyGeneral, i18nNamespace: "user" }),
      "From general"
    )
  })

  it("then the title in the schema", () => {
    assert.strictEqual(fieldLabel({ path: "users.0.name", node: nameNode, trans: translations({}) }), "Full name")
  })

  it("then the last name in the path, made readable", () => {
    assert.strictEqual(fieldLabel({ path: "firstName", node: undefined }), "First name")
    assert.strictEqual(fieldLabel({ path: "address.city", node: undefined }), "City")
    assert.strictEqual(fieldLabel({ path: "users.0.name", node: undefined }), "Name")
    assert.strictEqual(fieldLabel({ path: "tags.2", node: undefined }), "Tags")
  })

  it("name a tag after the union it chooses for", () => {
    assert.strictEqual(fieldLabel({ path: "shape._tag", node: undefined }), "Shape")
    assert.strictEqual(fieldLabel({ path: "rows.0._tag", node: undefined }), "Rows")
    assert.strictEqual(fieldLabel({ path: "_tag", node: undefined }), "_tag")
    const trans = translations({ "general.fields.shape._tag": "Kind of shape" })
    assert.strictEqual(fieldLabel({ path: "shape._tag", node: undefined, trans }), "Kind of shape")
  })

  it("name the choice of a union without a name of its own", () => {
    const trans = translations({ "general.fields.stops._tag": "Kind of stop" })
    const titled = describeSchema(Schema.Struct({}).annotate({ title: "Stop" }))
    assert.strictEqual(typeLabel({ path: "stops.0._tag", node: titled, label: "Given", trans }), "Given")
    assert.strictEqual(typeLabel({ path: "stops.0._tag", node: titled, trans }), "Kind of stop")
    assert.strictEqual(typeLabel({ path: "stops.0._tag", node: titled }), "Stop")
    assert.strictEqual(typeLabel({ path: "_tag", node: undefined }), "Type")
  })

  it("read the title of the branch the draft is on, also in rows", () => {
    const Pet = Schema.Union([
      Schema.TaggedStruct("Dog", { name: Schema.String.annotate({ title: "Dog's name" }) }),
      Schema.TaggedStruct("Cat", { name: Schema.String.annotate({ title: "Cat's name" }) })
    ])
    const schema = Schema.Struct({ pet: Pet, pets: Schema.Array(Pet) })
    const root = describeSchema(schema)
    const draft = { pet: { _tag: "Cat" }, pets: [{ _tag: "Dog" }, { _tag: "Cat" }] }
    const labelAt = (path: string) => fieldLabel({ path, node: lookup(root, path, draft) })
    assert.strictEqual(labelAt("pet.name"), "Cat's name")
    assert.strictEqual(labelAt("pets.0.name"), "Dog's name")
    assert.strictEqual(labelAt("pets.1.name"), "Cat's name")
  })
})
