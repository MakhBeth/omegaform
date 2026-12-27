import { assert, describe, it } from "@effect/vitest"
import { Effect, Redacted, Schema } from "effect"
import { pendingNumber } from "../../src/core/draft.ts"
import { describe as describeSchema } from "../../src/core/meta.ts"
import {
  addRow,
  adopt,
  change,
  clearField,
  follow,
  indexPath,
  init,
  isDirty,
  isStart,
  rejections,
  removeRow,
  reset,
  rowPath,
  rows,
  saved,
  submit,
  unfilled
} from "../../src/core/state.ts"

const Users = Schema.Struct({
  name: Schema.String,
  score: Schema.Finite,
  users: Schema.Array(Schema.Struct({
    email: Schema.String,
    phones: Schema.Array(Schema.String)
  }))
})
const root = describeSchema(Users)
const initial = {
  name: "Ada",
  users: [{ email: "a@x", phones: ["1", "2"] }, { email: "b@x", phones: ["3"] }, { email: "c@x", phones: [] }]
}
const start = () => init(root, initial)
const keysOf = (state: ReturnType<typeof start>, path: string) => rows(state, path).map((row) => row.key)
const usersOf = (state: ReturnType<typeof start>): ReadonlyArray<unknown> =>
  (state.draft as { users: ReadonlyArray<unknown> }).users

describe("rows", () => {
  it("have a key, an index and a path each", () => {
    const state = start()
    const [first, second] = rows(state, "users")
    assert.deepStrictEqual([first?.index, first?.path], [0, "users.0"])
    assert.deepStrictEqual([second?.index, second?.path], [1, "users.1"])
    assert.notStrictEqual(first?.key, second?.key)
    assert.lengthOf(rows(state, "users.0.phones"), 2)
    assert.deepStrictEqual(rows(state, "nothing"), [])
  })

  it("keep their keys when an earlier row goes, nested ones too", () => {
    const state = start()
    const [, second, third] = keysOf(state, "users")
    const phones = keysOf(state, "users.1.phones")
    const removed = removeRow(root, state, "users", 0)
    assert.deepStrictEqual(keysOf(removed, "users"), [second, third])
    assert.deepStrictEqual(keysOf(removed, "users.0.phones"), phones)
    assert.deepStrictEqual(removed.draft, { ...initial, users: initial.users.slice(1) })
  })

  it("get a new key when added, with the row's initial values", () => {
    const state = start()
    const before = keysOf(state, "users")
    const added = addRow(root, state, "users")
    const after = keysOf(added, "users")
    assert.deepStrictEqual(after.slice(0, 3), before)
    assert.notInclude(before, after[3])
    assert.deepStrictEqual(rows(added, "users")[3]?.path, "users.3")
    assert.deepStrictEqual(usersOf(added)[3], { email: "", phones: [] })
  })

  it("take a given row, into an empty list too", () => {
    const state = init(root)
    const added = addRow(root, state, "users", { email: "d@x" })
    assert.deepStrictEqual(usersOf(added), [{ email: "d@x", phones: [] }])
    assert.lengthOf(rows(added, "users"), 1)
  })

  it("start empty, and adding then removing one leaves the form clean", () => {
    const state = init(root)
    assert.deepStrictEqual(rows(state, "users"), [])
    assert.isFalse(isDirty(removeRow(root, addRow(root, state, "users"), "users", 0)))
  })

  it("leave an optional list as it was before the first one, so its minimum stops counting", () => {
    const Links = Schema.NonEmptyArray(Schema.String)
    const lists = describeSchema(
      Schema.Struct({ links: Schema.NullOr(Links), later: Schema.optionalKey(Links), needed: Links })
    )
    const start = init(lists, { needed: ["x"] })
    for (const path of ["links", "later"]) {
      const back = removeRow(lists, addRow(lists, start, path), path, 0)
      assert.deepStrictEqual(back.draft, start.draft, path)
      assert.lengthOf(rows(addRow(lists, back, path), path), 1)
    }
    assert.deepStrictEqual(removeRow(lists, start, "needed", 0).draft, { links: null, needed: [] })
  })

  it("keep their keys under a key named __proto__", () => {
    const state = init(root, JSON.parse('{"name": "Ada", "__proto__": [1, 2]}'))
    assert.strictEqual(Object.getPrototypeOf(state.rowKeys), Object.prototype)
    assert.lengthOf(rows(state, "__proto__"), 2)
  })

  it("are named by their keys in a path that outlives a removal, nested ones too", () => {
    const state = start()
    const path = rowPath(state.rowKeys, "users.1.phones.0")
    const [, second] = keysOf(state, "users")
    const [phone] = keysOf(state, "users.1.phones")
    assert.strictEqual(path, `users.#${second}.phones.#${phone}`)
    assert.strictEqual(indexPath(state.rowKeys, path), "users.1.phones.0")
    const removed = removeRow(root, state, "users", 0)
    assert.strictEqual(indexPath(removed.rowKeys, path), "users.0.phones.0")
    assert.isUndefined(indexPath(removed.rowKeys, rowPath(state.rowKeys, "users.0.phones.0")))
  })

  it("leave a path without keys as it is, and find an index next to a key", () => {
    const state = start()
    const [, second] = keysOf(state, "users")
    for (const path of ["", "name", "users.1.phones.0", "users.9.email"]) {
      assert.strictEqual(indexPath(state.rowKeys, path), path)
    }
    assert.strictEqual(indexPath(state.rowKeys, `users.#${second}.phones.0`), "users.1.phones.0")
  })

  it("take what counts as changed with them", () => {
    const typed = change(root, change(root, start(), "users.0.email", "x"), "users.1.email", "y")
    assert.deepStrictEqual(removeRow(root, typed, "users", 0).edited, ["users.0.email", "users"])
  })

  it("never reuse a key, even after a reset", () => {
    const state = start()
    const before = keysOf(state, "users")
    const after = keysOf(reset(removeRow(root, state, "users", 0)), "users")
    assert.lengthOf(after, 3)
    for (const key of after) assert.notInclude(before, key)
  })
})

describe("rows of a union that changes branch", () => {
  const sizes = Schema.Array(Schema.Literals(["S", "M"])).pipe(Schema.withConstructorDefault(Effect.succeed(["M" as const])))
  const pets = describeSchema(Schema.Struct({
    people: Schema.Array(Schema.Struct({
      pet: Schema.Union([
        Schema.TaggedStruct("Dog", { sizes: Schema.Array(Schema.String), names: Schema.Array(Schema.String) }),
        Schema.TaggedStruct("Cat", { sizes, names: Schema.Array(Schema.String) })
      ])
    }))
  }))
  const state = init(pets, { people: [{ pet: { _tag: "Dog", sizes: ["XL"], names: ["Rex"] } }, {}] })
  const switched = change(pets, state, "people.0.pet._tag", "Cat")

  it("get new keys when their list restarts", () => {
    assert.lengthOf(keysOf(switched, "people.0.pet.sizes"), 1)
    assert.notDeepEqual(keysOf(switched, "people.0.pet.sizes"), keysOf(state, "people.0.pet.sizes"))
  })

  it("keep their keys when their list stays, and so do the rows around the union", () => {
    assert.deepStrictEqual(keysOf(switched, "people.0.pet.names"), keysOf(state, "people.0.pet.names"))
    assert.deepStrictEqual(keysOf(switched, "people"), keysOf(state, "people"))
  })
})

describe("server errors", () => {
  const [first, second, name, general] = [
    { path: "users.0.email", message: "taken" },
    { path: "users.1.email", message: "taken" },
    { path: "name", message: "bad" },
    { path: "", message: "general" }
  ] as const
  const rejected = [first, second, name, general]

  it("hide on a path changed after the submit, and under it", () => {
    const submitted = submit(start())
    assert.deepStrictEqual(rejections(submitted, rejected), rejected)
    const edited = change(root, submitted, "users.1.email", "new@x")
    assert.deepStrictEqual(rejections(edited, rejected), [first, name, general])
    const parent = change(root, submitted, "users.1", { email: "z@x", phones: [] })
    assert.deepStrictEqual(rejections(parent, rejected), [first, name, general])
  })

  it("hide on a value when something inside it changes, but not the general ones", () => {
    const submitted = submit(start())
    const errors = [{ path: "users.1", message: "bad" }, { path: "users.0", message: "bad" }, general]
    const edited = change(root, submitted, "users.1.email", "new@x")
    assert.deepStrictEqual(rejections(edited, errors), [{ path: "users.0", message: "bad" }, general])
  })

  it("hide those of a union whose tag is changed or emptied", () => {
    const Pet = Schema.Union([
      Schema.TaggedStruct("Dog", { name: Schema.String }),
      Schema.TaggedStruct("Cat", { name: Schema.String, lives: Schema.Finite })
    ])
    const pets = describeSchema(Schema.Struct({ pet: Schema.NullOr(Pet) }))
    const submitted = submit(init(pets, { pet: { _tag: "Cat", name: "Tom", lives: 9 } }))
    const errors = [{ path: "pet.name", message: "bad" }, { path: "pet.lives", message: "bad" }]
    assert.deepStrictEqual(rejections(change(pets, submitted, "pet._tag", "Dog"), errors), [])
    assert.deepStrictEqual(rejections(clearField(pets, submitted, "pet._tag"), errors), [])
  })

  it("hide all the rows' errors when a row comes or goes, until the next submit", () => {
    const submitted = submit(start())
    const users = (state: typeof submitted) => rejections(state, rejected).filter((error) => error.path.startsWith("users"))
    assert.deepStrictEqual(users(addRow(root, submitted, "users")), [])
    assert.deepStrictEqual(users(removeRow(root, submitted, "users", 2)), [])
    assert.lengthOf(users(submit(removeRow(root, submitted, "users", 2))), 2)
  })
})

describe("transitions", () => {
  it("reset drops what was typed, numbers still being typed included", () => {
    const state = change(root, change(root, start(), "score", pendingNumber("-")), "name", "Bob")
    const back = reset(state)
    assert.deepStrictEqual(back.draft, start().draft)
    assert.isFalse(back.submitted)
    assert.isFalse(isDirty(back))
  })

  it("isDirty turns false when the initial value is written back", () => {
    const state = start()
    const changed = change(root, state, "name", "Bob")
    assert.isTrue(isDirty(changed))
    assert.isFalse(isDirty(change(root, changed, "name", "Ada")))
    const typed = change(root, state, "score", 3)
    assert.isTrue(isDirty(typed))
    assert.isFalse(isDirty(clearField(root, typed, "score")))
  })

  it("isDirty turns false when an optional field is typed into and emptied", () => {
    const schema = Schema.Struct({ nick: Schema.optional(Schema.String), age: Schema.optional(Schema.Finite) })
    const optional = describeSchema(schema)
    const state = init(optional)
    const typed = change(optional, change(optional, state, "nick", "x"), "age", 3)
    assert.isTrue(isDirty(typed))
    assert.isFalse(isDirty(clearField(optional, clearField(optional, typed, "nick"), "age")))
  })

  it("submit marks the attempt and forgets the edits", () => {
    const state = change(root, start(), "name", "Bob")
    assert.deepStrictEqual(state.edited, ["name"])
    const submitted = submit(state)
    assert.isTrue(submitted.submitted)
    assert.deepStrictEqual(submitted.edited, [])
  })

  it("change and clear return the same state when nothing changes", () => {
    const state = start()
    assert.strictEqual(change(root, state, "name", "Ada"), state)
    assert.strictEqual(clearField(root, state, "score"), state)
    assert.strictEqual(removeRow(root, state, "users", 9), state)
  })
})

describe("values nobody gave", () => {
  const out = (...names: ReadonlyArray<string>) => (name: string) => names.includes(name)
  const missing = (schema: Schema.Top, initial: unknown, ...names: ReadonlyArray<string>) => {
    const root = describeSchema(schema)
    return unfilled(root, init(root, initial), out(...names))
  }
  const Id = Schema.Struct({ id: Schema.String })

  it("are the ones the form made up, not the ones in initial", () => {
    assert.deepStrictEqual(missing(Id, undefined, "id"), ["id"])
    assert.deepStrictEqual(missing(Id, {}, "id"), ["id"])
    assert.deepStrictEqual(missing(Id, { id: "42" }, "id"), [])
    assert.deepStrictEqual(missing(Id, { id: "" }, "id"), [])
    const Both = Schema.Struct({ on: Schema.Boolean, tags: Schema.Array(Schema.String) })
    assert.deepStrictEqual(missing(Both, {}, "on", "tags"), ["on", "tags"])
    assert.deepStrictEqual(missing(Both, { on: false, tags: [] }, "on", "tags"), [])
  })

  it("leave alone the fields that aren't out", () => {
    const Two = Schema.Struct({ id: Schema.String, name: Schema.String })
    assert.deepStrictEqual(missing(Two, {}, "id"), ["id"])
    assert.deepStrictEqual(missing(Two, {}), [])
  })

  it("come in the order of the schema", () => {
    const schema = Schema.Struct({ id: Schema.String, address: Id })
    assert.deepStrictEqual(missing(schema, { address: {} }, "id", "address.id"), ["id", "address.id"])
  })

  it("are a list itself at the root, when initial has none", () => {
    const list = Schema.Array(Schema.String)
    assert.deepStrictEqual(missing(list, undefined, ""), [""])
    assert.deepStrictEqual(missing(list, [], ""), [])
  })

  it("don't count a default on the field itself, but do count one on the struct around it", () => {
    const constructed = Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("")))
    const decoded = Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed("")))
    for (const id of [constructed, decoded]) assert.deepStrictEqual(missing(Schema.Struct({ id }), {}, "id"), [])
    const address = Id.pipe(Schema.withConstructorDefault(Effect.succeed({ id: "" })))
    for (const initial of [{}, { address: {} }]) {
      assert.deepStrictEqual(missing(Schema.Struct({ address }), initial, "address.id"), ["address.id"])
    }
  })

  it("don't count the plain items of a list with a default, but do count the fields of its structs", () => {
    const days = Schema.Array(Schema.Boolean)
    const some = Effect.succeed([true, false])
    const nested = Schema.Array(days).pipe(Schema.withConstructorDefault(Effect.succeed([[false], []])))
    const pair = Schema.Tuple([Schema.String, Schema.Boolean])
    const lists = [
      days.pipe(Schema.withConstructorDefault(some)),
      days.pipe(Schema.withDecodingDefault(some)),
      days.pipe(Schema.withDecodingDefaultKey(some)),
      nested,
      pair.pipe(Schema.withConstructorDefault(Effect.succeed(["", false] as const)))
    ]
    for (const list of lists) assert.deepStrictEqual(missing(Schema.Struct({ list }), {}, "list"), [])
    const people = Schema.Array(Id).pipe(Schema.withConstructorDefault(Effect.succeed([{ id: "" }])))
    assert.deepStrictEqual(missing(Schema.Struct({ people }), {}, "people", "people.id"), ["people.0.id"])
  })

  it("don't count what initial gave, once written and emptied again", () => {
    const schema = describeSchema(Schema.Struct({ id: Schema.String, tags: Schema.Array(Schema.String) }))
    const given = init(schema, { id: "", tags: [] })
    const typed = clearField(schema, change(schema, given, "id", "x"), "id")
    const listed = removeRow(schema, addRow(schema, typed, "tags", "a"), "tags", 0)
    assert.deepStrictEqual(listed.draft, given.draft)
    assert.deepStrictEqual(unfilled(schema, listed, out("id", "tags")), [])
  })

  it("don't count a field that can be missing", () => {
    const text = Schema.String
    for (const id of [Schema.NullOr(text), Schema.optionalKey(text), Schema.optional(text)]) {
      assert.deepStrictEqual(missing(Schema.Struct({ id }), {}, "id"), [])
    }
  })

  it("don't count what the form didn't make up", () => {
    const schema = Schema.Struct({ id: Schema.NonEmptyString, n: Schema.Finite })
    assert.deepStrictEqual(missing(schema, {}, "id", "n"), ["id"])
    const Choice = Schema.Struct({ size: Schema.Literals(["", "a"]) })
    assert.deepStrictEqual(missing(Choice, {}, "size"), [])
    assert.deepStrictEqual(missing(Choice, { size: "" }, "size"), [])
  })

  it("don't count the plain rows of a list that can be missing, but do count the fields of its structs", () => {
    const tags = Schema.Array(Schema.String)
    for (const list of [Schema.optional(tags), Schema.NullOr(tags), Schema.UndefinedOr(tags)]) {
      const root = describeSchema(Schema.Struct({ list }))
      assert.deepStrictEqual(unfilled(root, addRow(root, init(root), "list"), out("list")), [])
    }
    const people = describeSchema(Schema.Struct({ people: Schema.NullOr(Schema.Array(Id)) }))
    assert.deepStrictEqual(
      unfilled(people, addRow(people, init(people), "people"), out("people", "people.id")),
      ["people.0.id"]
    )
  })

  it("are inside a struct that is out, and only on the current branch of a union", () => {
    const Address = Schema.Struct({ address: Schema.Struct({ id: Schema.String, zip: Schema.String }) })
    assert.deepStrictEqual(missing(Address, {}, "address", "address.id", "address.zip"), ["address.id", "address.zip"])
    const Pet = Schema.Struct({
      pet: Schema.Union([
        Schema.TaggedStruct("Dog", { name: Schema.String }),
        Schema.TaggedStruct("Cat", { lives: Schema.String })
      ])
    })
    assert.deepStrictEqual(missing(Pet, { pet: { _tag: "Dog" } }, "pet.lives"), [])
    assert.deepStrictEqual(missing(Pet, { pet: { _tag: "Cat" } }, "pet.lives"), ["pet.lives"])
  })

  it("are the ones of a field that another branch starts again", () => {
    const Pet = Schema.Struct({
      pet: Schema.Union([
        Schema.TaggedStruct("Cat", { id: Schema.Boolean, name: Schema.String }),
        Schema.TaggedStruct("Dog", { id: Schema.String, name: Schema.String })
      ])
    })
    const root = describeSchema(Pet)
    const given = init(root, { pet: { _tag: "Cat", id: false, name: "" } })
    const found = (state: ReturnType<typeof init>) => unfilled(root, state, out("pet.id", "pet.name"))
    assert.deepStrictEqual(found(given), [])
    assert.deepStrictEqual(found(change(root, given, "pet._tag", "Dog")), ["pet.id"])
    assert.deepStrictEqual(found(change(root, given, "pet", { _tag: "Dog", name: "" })), ["pet.id"])
    const typed = change(root, change(root, given, "pet.name", "Rex"), "pet._tag", "Dog")
    assert.deepStrictEqual(found(clearField(root, typed, "pet.name")), ["pet.id"])
  })

  it("don't count a secret that initial gives as an empty Redacted", () => {
    const Pin = Schema.Struct({ pin: Schema.RedactedFromValue(Schema.String) })
    assert.deepStrictEqual(missing(Pin, {}, "pin"), ["pin"])
    assert.deepStrictEqual(missing(Pin, { pin: Redacted.make("") }, "pin"), [])
  })

  describe("in rows", () => {
    const people = describeSchema(Schema.Struct({ people: Schema.Array(Id) }))
    const state = init(people, { people: [{ id: "" }, { id: "" }] })
    const ids = (state: ReturnType<typeof init>) => unfilled(people, state, out("people.id"))

    it("follow the rows that stay", () => {
      const removed = removeRow(people, state, "people", 0)
      assert.deepStrictEqual(ids(removed), [])
      assert.deepStrictEqual(ids(addRow(people, state, "people")), ["people.2.id"])
      const replaced = addRow(people, removed, "people")
      assert.deepStrictEqual(ids(replaced), ["people.1.id"])
      assert.deepStrictEqual(ids(reset(replaced)), [])
    })

    it("are in a new row that takes the place of one from initial", () => {
      const one = init(people, { people: [{ id: "" }] })
      const replaced = addRow(people, removeRow(people, one, "people", 0), "people")
      assert.deepStrictEqual(ids(replaced), ["people.0.id"])
    })

    it("are still tracked by row after a reset", () => {
      const back = reset(removeRow(people, state, "people", 0))
      assert.deepStrictEqual(ids(removeRow(people, back, "people", 0)), [])
    })

    it("are the empty rows of a list of text", () => {
      const tags = describeSchema(Schema.Struct({ tags: Schema.Array(Schema.String) }))
      const given = init(tags, { tags: [""] })
      assert.deepStrictEqual(unfilled(tags, addRow(tags, given, "tags"), out("tags")), ["tags.1"])
    })
  })

  it("are all those of a struct that went and came back, until a reset", () => {
    const schema = describeSchema(Schema.Struct({
      address: Schema.NullOr(
        Schema.Struct({ id: Schema.String, on: Schema.Boolean, tags: Schema.Array(Schema.String) })
      ),
      name: Schema.String
    }))
    const all = ["address.id", "address.on", "address.tags"]
    const found = (state: ReturnType<typeof init>) => unfilled(schema, state, out(...all))
    const given = init(schema, { address: { id: "", on: false, tags: [] } })
    assert.deepStrictEqual(found(given), [])
    assert.deepStrictEqual(found(change(schema, given, "name", "Ada")), [])
    const emptied = clearField(schema, given, "address")
    assert.deepStrictEqual(found(emptied), [])
    const back = change(schema, emptied, "address", {})
    assert.deepStrictEqual(found(back), all)
    assert.deepStrictEqual(found(reset(back)), [])
  })
})

describe("a change in a row that isn't there", () => {
  it("does nothing, in an empty list, past its end or inside a list that is null", () => {
    const people = Schema.Array(Schema.Struct({ name: Schema.String }))
    const root = describeSchema(Schema.Struct({ people, more: Schema.NullOr(people) }))
    const [empty, one] = [init(root), init(root, { people: [{ name: "Ada" }] })]
    for (const path of ["people.0.name", "people.0", "people.1.name", "more.0.name"]) {
      assert.strictEqual(change(root, empty, path, "Roma"), empty, path)
    }
    assert.strictEqual(change(root, one, "people.1.name", "Roma"), one)
    assert.strictEqual(change(root, one, "people.2.name", "Roma"), one)
  })

  it("does nothing in a list of another branch", () => {
    const Team = Schema.TaggedStruct("Team", { members: Schema.Array(Schema.Struct({ city: Schema.String })) })
    const Who = Schema.Struct({ who: Schema.Union([Schema.TaggedStruct("One", { name: Schema.String }), Team]) })
    const root = describeSchema(Who)
    const state = init(root, { who: { _tag: "One", name: "Ada" } })
    assert.strictEqual(change(root, state, "who.members.1.city", "Roma"), state)
  })

  it("fills in the second position of a tuple before the first", () => {
    const root = describeSchema(Schema.Struct({ pair: Schema.Tuple([Schema.String, Schema.String]) }))
    const second = change(root, init(root), "pair.1", "b")
    assert.deepStrictEqual(change(root, second, "pair.0", "a").draft, { pair: ["a", "b"] })
  })
})

describe("a save", () => {
  const nameOf = (state: ReturnType<typeof start>) => (state.draft as { name: string }).name

  it("makes what was submitted the new start", () => {
    const sent = submit(change(root, start(), "name", "Grace"))
    const after = saved(sent, sent)
    assert.isFalse(isDirty(after))
    assert.strictEqual(after.draft, sent.draft)
    assert.strictEqual(after.rowKeys, sent.rowKeys)
    assert.isTrue(after.submitted)
    assert.strictEqual(nameOf(reset(change(root, after, "name", "Hedy"))), "Grace")
  })

  it("leaves out what changed meanwhile", () => {
    const sent = submit(change(root, start(), "name", "Grace"))
    const after = saved(change(root, sent, "name", "Hedy"), sent)
    assert.strictEqual(nameOf(after), "Hedy")
    assert.isTrue(isDirty(after))
    assert.strictEqual(nameOf(reset(after)), "Grace")
  })

  it("keeps out a row taken out before it, and a reset gives new keys", () => {
    const sent = submit(removeRow(root, start(), "users", 0))
    const after = saved(sent, sent)
    const back = reset(removeRow(root, after, "users", 0))
    assert.deepStrictEqual(usersOf(back), initial.users.slice(1))
    assert.isEmpty(keysOf(back, "users").filter((key) => keysOf(after, "users").includes(key)))
  })

  it("keeps the blanks of initial on their rows", () => {
    const people = describeSchema(Schema.Struct({ people: Schema.Array(Schema.Struct({ id: Schema.String })) }))
    const missing = (state: ReturnType<typeof init>) => unfilled(people, state, (name) => name === "people.id")
    const given = init(people, { people: [{ id: "x" }, { id: "" }] })
    const sent = submit(removeRow(people, given, "people", 0))
    const back = reset(saved(sent, sent))
    assert.deepStrictEqual(missing(back), [])
    assert.deepStrictEqual(missing(addRow(people, back, "people")), ["people.1.id"])
  })
})

describe("follow", () => {
  it("keeps the row keys of a list that stays the same", () => {
    const users = [{ email: "a@b.c", phones: ["1"] }]
    const before = init(root, { name: "Ada", users })
    const same = follow(root, before, { name: "Grace", users })
    assert.strictEqual(rowPath(same.rowKeys, "users.0.phones.0"), rowPath(before.rowKeys, "users.0.phones.0"))
    assert.isFalse(isDirty(same))
    const other = follow(root, before, { name: "Ada", users: [{ email: "x@y.z", phones: ["1"] }] })
    assert.notStrictEqual(rowPath(other.rowKeys, "users.0"), rowPath(before.rowKeys, "users.0"))
  })
})

describe("adopt", () => {
  const user = (email: string) => ({ email, phones: ["1"] })
  const start = { name: "Ada", score: 1, users: [user("a@b.c")] }

  it("keeps what changed, and takes the rest", () => {
    const state = change(root, init(root, start), "name", "Grace")
    const { kept, state: next } = adopt(root, state, { name: "ADA", score: 2, users: [user("x@y.z")] })
    assert.deepStrictEqual(next.draft, { name: "Grace", score: 2, users: [user("x@y.z")] })
    assert.deepStrictEqual(kept, ["name"])
    assert.isTrue(isDirty(next))
    assert.deepStrictEqual(reset(next).draft, { name: "ADA", score: 2, users: [user("x@y.z")] })
  })

  it("keeps a changed list whole, with its rows", () => {
    const state = change(root, init(root, { ...start, users: [user("a"), user("b")] }), "users.1.email", "c")
    const { kept, state: next } = adopt(root, state, { name: "Ada", score: 2, users: [user("A")] })
    assert.deepStrictEqual(next.draft, { name: "Ada", score: 2, users: [user("a"), user("c")] })
    assert.deepStrictEqual(kept, ["users"])
    assert.strictEqual(rowPath(next.rowKeys, "users.1"), rowPath(state.rowKeys, "users.1"))
  })

  it("keeps a union on another branch whole", () => {
    const Owner = Schema.Struct({
      pet: Schema.Union([
        Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
        Schema.TaggedStruct("Dog", { breed: Schema.String })
      ]),
      revision: Schema.Finite
    })
    const owner = describeSchema(Owner)
    const state = change(owner, init(owner, { pet: { _tag: "Cat", lives: 9 }, revision: 1 }), "pet._tag", "Dog")
    const { kept, state: next } = adopt(owner, state, { pet: { _tag: "Cat", lives: 8 }, revision: 2 })
    assert.deepStrictEqual(next.draft, { ...state.draft as object, revision: 2 })
    assert.deepStrictEqual(kept, ["pet"])
  })

  it("knows the same start", () => {
    const state = change(root, init(root, start), "name", "Grace")
    assert.isTrue(isStart(root, state, { ...start }))
    assert.isFalse(isStart(root, state, { ...start, score: 2 }))
  })
})
