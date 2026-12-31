import { assert, describe, it } from "@effect/vitest"
import { Effect, Redacted, Schema } from "effect"
import type { ValidationIssue } from "../../src/core/issue.ts"
import type { PostedEntries } from "../../src/core/form/posted.ts"
import { begin } from "../../src/core/form/model.ts"
import { keysOf } from "../../src/core/form/rows.ts"
import { withoutUnfilledRows } from "../../src/form/blank.ts"
import * as Form from "../../src/form/form.ts"
import { type Posted, read as readPost, withPosts } from "../../src/form/posted.ts"
import { withSecrets } from "../../src/form/secrets.ts"
import { pendingDate, pendingNumber, pendingTime } from "./page.ts"

interface Reading {
  readonly schema: Schema.Codec<unknown, unknown>
  readonly omitUnfilledRows?: "all" | ReadonlyArray<string>
}

type Result<S> =
  | { readonly ok: true; readonly value: unknown; readonly state: S }
  | { readonly ok: false; readonly state: S }

/** `S` is the state for drawing the form again, which only the form knows. */
interface Subject<S> {
  readonly read: (form: Reading, data: PostedEntries, options?: { readonly initial?: unknown }) => Result<S>
  readonly draftIn: (read: Result<S>) => unknown
  /** The keys of the rows in each list at the root. */
  readonly keysIn: (read: Result<S>) => unknown
  readonly issuesIn: (read: Result<S>) => ReadonlyArray<ValidationIssue>
}

const { draftIn, issuesIn, keysIn, read }: Subject<Posted> = {
  read: ({ omitUnfilledRows, schema }, data, options) => {
    const form = withPosts(withSecrets(Form.fromSpec(Form.make("Example", schema).form)))
    const all = omitUnfilledRows === undefined ? form : withoutUnfilledRows(form, omitUnfilledRows)
    return readPost(all as never, data, options)
  },
  draftIn: ({ state }) => state.draft,
  keysIn: ({ state: { draft } }) =>
    Object.fromEntries(
      Object.entries(draft as {}).flatMap(([name, held]) =>
        Array.isArray(held) ? [[name, keysOf(begin(draft), name).keys]] : []
      )
    ),
  issuesIn: ({ state }) => state.errors
}

type Pairs = ReadonlyArray<readonly [string, string | File]>

const post = (...pairs: Pairs): PostedEntries => pairs

/** What the schema gives for one field called `a`. */
const valueOf = (field: Schema.Codec<unknown, unknown>, pairs: Pairs, initial?: unknown) => {
  const options = initial === undefined ? {} : { initial: { a: initial } }
  const posted = read({ schema: Schema.Struct({ a: field }) }, pairs, options)
  return posted.ok ? posted.value : issuesIn(posted).map((issue) => `${issue.path} ${"key" in issue ? issue.key : issue.message}`)
}

const draftOf = (field: Schema.Codec<unknown, unknown>, pairs: Pairs) =>
  draftIn(read({ schema: Schema.Struct({ a: field }) }, pairs))

const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  age: Schema.Finite,
  plan: Schema.Literals(["Free", "Pro"]),
  news: Schema.Boolean
})

describe("read", () => {
  it("gives the decoded value, from a FormData or a URLSearchParams", () => {
    const text = "name=Ada&age=1%2C5&plan=Pro&news=false&news=true"
    const data = new FormData()
    for (const [name, value] of new URLSearchParams(text)) data.append(name, value)
    for (const entries of [data, new URLSearchParams(text)]) {
      const posted = read({ schema: Contact }, entries)
      assert.isTrue(posted.ok)
      if (posted.ok) assert.deepStrictEqual(posted.value, { name: "Ada", age: 1.5, plan: "Pro", news: true })
    }
  })

  it("gives what was typed and the errors by field", () => {
    const posted = read({ schema: Contact }, post(["name", ""], ["age", "12a"], ["plan", ""], ["news", "false"]))
    assert.isFalse(posted.ok)
    assert.deepStrictEqual(draftIn(posted), { name: "", age: pendingNumber("12a"), news: false })
    assert.deepStrictEqual(issuesIn(posted).map(({ path }) => path), ["name", "age", "plan"])
  })

  it("reads each kind of control", () => {
    const Tags = Schema.Array(Schema.Literals(["x", "y"]))
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a.box", ""]], true), { a: false })
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a", "on"], ["a.box", ""]], true), { a: true })
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a", "false"]], true), { a: false })
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a", "on"]]), { a: true })
    assert.deepStrictEqual(valueOf(Schema.NullOr(Schema.Boolean), [["a", ""]], true), { a: null })
    assert.deepStrictEqual(valueOf(Schema.Literals([1, "1", true]), [["a", "1"]]), { a: 1 })
    assert.deepStrictEqual(valueOf(Schema.Literals([1, "1", true]), [["a", "1'"]]), { a: "1" })
    assert.deepStrictEqual(valueOf(Tags, [["a", ""], ["a", "x"], ["a", "y"]]), { a: ["x", "y"] })
    assert.deepStrictEqual(valueOf(Tags, [["a", ""]], ["x"]), { a: [] })
    assert.deepStrictEqual(valueOf(Schema.String, [["a", "9pm"], ["a.time", ""]]), { a: "21:00" })
    assert.deepStrictEqual(valueOf(Schema.String, [["a", "one\r\ntwo"]]), { a: "one\ntwo" })
    assert.deepStrictEqual(
      valueOf(Schema.DateFromString, [["a.day", "3"], ["a.month", "2"], ["a.year", "2024"]]),
      { a: new Date("2024-02-03") }
    )
  })

  it("keeps text that isn't a value yet", () => {
    assert.deepStrictEqual(draftOf(Schema.Finite, [["a", "-"]]), { a: pendingNumber("-") })
    assert.deepStrictEqual(draftOf(Schema.String, [["a", "9:"], ["a.time", ""]]), { a: pendingTime("9:") })
    assert.deepStrictEqual(
      draftOf(Schema.DateFromString, [["a.day", "31"], ["a.month", "2"], ["a.year", ""]]),
      { a: pendingDate({ day: "31", month: "2", year: "" }) }
    )
  })

  it("empties a field as the page does", () => {
    const empty: Pairs = [["a", ""]]
    assert.deepStrictEqual(valueOf(Schema.String, empty, "x"), { a: "" })
    assert.deepStrictEqual(valueOf(Schema.NullOr(Schema.String), empty, "x"), { a: null })
    assert.deepStrictEqual(valueOf(Schema.optionalKey(Schema.String) as never, empty, "x"), {})
    // Nobody touched it, so it isn't written as `null`.
    assert.deepStrictEqual(valueOf(Schema.optionalKey(Schema.NullOr(Schema.String)) as never, empty), {})
    assert.deepStrictEqual(valueOf(Schema.NonEmptyString, empty), ["a validation.empty"])
  })

  it("keeps what a field sent back unchanged holds", () => {
    const parts: Pairs = [["a.day", "3"], ["a.month", "2"], ["a.year", "2024"]]
    assert.deepStrictEqual(valueOf(Schema.DateFromString, parts, "2024-02-03T10:00:00.000Z"), {
      a: new Date("2024-02-03T10:00:00.000Z")
    })
    assert.deepStrictEqual(valueOf(Schema.String, [["a", "14:30:00"], ["a.time", ""]], "14:30:00"), { a: "14:30:00" })
  })

  it("keeps the initial value of a field the page doesn't draw", () => {
    const Row = Schema.Struct({ id: Schema.String, name: Schema.NonEmptyString, active: Schema.Boolean })
    const posted = read({ schema: Row }, post(["name", "Grace"]), { initial: { id: "7", name: "Ada", active: true } })
    assert.deepStrictEqual(posted.ok && posted.value, { id: "7", name: "Grace", active: true })
  })

  it("doesn't take an empty text nobody saw for an answer", () => {
    const WithDefault = Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("x")))
    const Both = Schema.Struct({ a: Schema.String, b: WithDefault })
    const posted = read({ schema: Both }, post())
    assert.isFalse(posted.ok)
    assert.deepStrictEqual(issuesIn(posted), [{ path: "a", key: "validation.empty" }])
    assert.isTrue(read({ schema: Both }, post(["a", ""])).ok)
  })

  it("reads the rows that were drawn", () => {
    const Team = Schema.Struct({
      people: Schema.Array(Schema.Struct({ id: Schema.optionalKey(Schema.String), name: Schema.NonEmptyString })),
      links: Schema.Array(Schema.String)
    })
    const posted = read(
      { schema: Team },
      post(["people.1.name", "Grace"], ["people.0.name", "Ada"], ["links.0", "one"], ["links.1", ""]),
      { initial: { people: [{ id: "1", name: "A" }, { id: "2", name: "G" }] } }
    )
    assert.deepStrictEqual(posted.ok && posted.value, {
      people: [{ id: "1", name: "Ada" }, { id: "2", name: "Grace" }],
      links: ["one", ""]
    })
  })

  it("keeps a row left blank, and the ones after it", () => {
    const Person = Schema.Struct({ name: Schema.NonEmptyString, age: Schema.Finite })
    const blankFirst = post(["people.0.name", ""], ["people.0.age", ""], ["people.1.name", "Ada"], ["people.1.age", "36"])
    for (const people of [Schema.Array(Person), Schema.NonEmptyArray(Person)]) {
      const posted = read({ schema: Schema.Struct({ people }) }, blankFirst)
      assert.isFalse(posted.ok)
      assert.deepStrictEqual(issuesIn(posted).map(({ path }) => path), ["people.0.name", "people.0.age"])
      assert.deepStrictEqual(draftIn(posted), { people: [{ name: "" }, { name: "Ada", age: 36 }] })
    }
    const last = read({ schema: Schema.Struct({ people: Schema.Array(Person) }) }, post(["people.0.name", ""]))
    assert.deepStrictEqual(draftIn(last), { people: [{ name: "" }] })
  })

  it("keeps the place of a blank row that is a list or may be null", () => {
    const Lists = Schema.Struct({ a: Schema.Array(Schema.Array(Schema.Struct({ name: Schema.NonEmptyString }))) })
    const lists = read({ schema: Lists }, post(["a.0.0.name", ""], ["a.1.0.name", "Ada"]))
    assert.deepStrictEqual(draftIn(lists), { a: [[{ name: "" }], [{ name: "Ada" }]] })
    const Pet = Schema.NullOr(Schema.Union([Schema.TaggedStruct("Cat", {}), Schema.TaggedStruct("Dog", {})]))
    const pets = read({ schema: Schema.Struct({ a: Schema.Array(Pet) }) }, post(["a.0._tag", ""], ["a.1._tag", "Dog"]))
    assert.deepStrictEqual(pets.ok && pets.value, { a: [null, { _tag: "Dog" }] })
  })

  it("reads the branch that was chosen, and asks for its fields", () => {
    const Pet = Schema.Union([
      Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
      Schema.TaggedStruct("Dog", { breed: Schema.NonEmptyString })
    ])
    const schema = Schema.Struct({ pet: Pet })
    const cat = read({ schema }, post(["pet.lives", "9"], ["pet._tag", "Cat"]))
    assert.deepStrictEqual(cat.ok && cat.value, { pet: { _tag: "Cat", lives: 9 } })
    const initial = { pet: { _tag: "Cat", lives: 9 } } as const
    const dog = read({ schema }, post(["pet.lives", "9"], ["pet._tag", "Dog"]), { initial })
    assert.deepStrictEqual(issuesIn(dog).map(({ path }) => path), ["pet.breed"])
    const maybe = read({ schema: Schema.Struct({ pet: Schema.NullOr(Pet) }) }, post(["pet._tag", ""]))
    assert.deepStrictEqual(maybe.ok && maybe.value, { pet: null })
  })

  it("reads files, and never sends them back", () => {
    const file = new File(["hello"], "hello.txt")
    const AnyFile = Schema.instanceOf(File)
    const posted = read({ schema: Schema.Struct({ a: AnyFile, b: Schema.NonEmptyString }) }, post(["a", file], ["b", ""]))
    assert.isFalse(posted.ok)
    assert.notProperty(draftIn(posted), "a")
    assert.deepStrictEqual(issuesIn(posted).map(({ path }) => path), ["b", "a"])
    assert.deepStrictEqual(valueOf(AnyFile, [["a", file]]), { a: file })
    assert.deepStrictEqual(valueOf(Schema.Array(AnyFile), [["a", file], ["a", new File([], "")]]), { a: [file] })
    assert.deepStrictEqual(valueOf(Schema.String, [["a", file]], "text"), { a: "text" })
  })
})

describe("secrets", () => {
  const Account = Schema.Struct({
    email: Schema.NonEmptyString,
    password: Schema.Redacted(Schema.String.check(Schema.isMinLength(8))),
    pin: Schema.RedactedFromValue(Schema.String),
    keys: Schema.Array(Schema.Struct({ secret: Schema.RedactedFromValue(Schema.NonEmptyString) }))
  })

  it("decodes them and never puts them in the state", () => {
    const posted = read(
      { schema: Account },
      post(["email", "a@b.c"], ["password", "hunter2hunter2"], ["pin", "hunter2"], ["keys.0.secret", "hunter2"])
    )
    assert.isTrue(posted.ok)
    if (posted.ok) {
      assert.deepNestedPropertyVal(posted.value, "password", Redacted.make("hunter2hunter2"))
    }
    assert.notInclude(JSON.stringify(posted.state), "hunter2")
    assert.deepStrictEqual(issuesIn(posted), [
      { path: "password", key: "validation.again" },
      { path: "pin", key: "validation.again" },
      { path: "keys.0.secret", key: "validation.again" }
    ])
  })

  it("never puts them in the errors, nor those of `initial` in the state", () => {
    const posted = read(
      { schema: Account },
      post(["email", ""], ["password", "hunter2"]),
      { initial: { pin: "hunter2", keys: [{ secret: "hunter2" }] } }
    )
    assert.isFalse(posted.ok)
    assert.notInclude(JSON.stringify(posted.state), "hunter2")
    assert.deepStrictEqual(issuesIn(posted).map(({ path }) => path), ["email", "password"])
  })

  it("finds one where the form has no name for it", () => {
    const Secret = Schema.RedactedFromValue(Schema.String)
    const Tokens = Schema.Struct({ a: Schema.String, tokens: Schema.Record(Schema.String, Secret) })
    const posted = read({ schema: Tokens }, post(["a", "x"]), { initial: { tokens: { api: "hunter2" } } })
    assert.isTrue(posted.ok)
    assert.notInclude(JSON.stringify(posted.state), "hunter2")
  })
})

describe("what the page would have given", () => {
  const WithDefault = Schema.Finite.pipe(Schema.withConstructorDefault(Effect.succeed(42)))

  it("doesn't put a default back in an emptied field", () => {
    assert.deepStrictEqual(valueOf(WithDefault, [["a", ""]], 7), ["a validation.empty"])
    const Nested = Schema.Struct({ b: WithDefault, c: Schema.String })
    assert.deepStrictEqual(valueOf(Nested, [["a.b", ""], ["a.c", "x"]]), ["a.b validation.empty"])
    assert.deepStrictEqual(valueOf(Schema.Array(Nested), [["a.0.b", ""], ["a.0.c", "x"]]), ["a.0.b validation.empty"])
    const secret = Schema.Struct({ b: WithDefault, pin: Schema.Redacted(Schema.String) })
    assert.deepStrictEqual(draftOf(secret, [["a.b", ""], ["a.pin", "1234"]]), { a: { pin: "" } })
  })

  it("gives the defaults of what the page doesn't draw in a new row or struct", () => {
    const Nested = Schema.Struct({ b: WithDefault, c: Schema.String })
    assert.deepStrictEqual(valueOf(Schema.Array(Nested), [["a.0.c", "x"]]), { a: [{ b: 42, c: "x" }] })
    assert.deepStrictEqual(valueOf(Schema.NullOr(Nested), [["a.c", "x"]]), { a: { b: 42, c: "x" } })
  })

  it("reads a struct that wasn't there whatever the order of its fields", () => {
    const Nested = Schema.NullOr(Schema.Struct({ b: WithDefault, c: Schema.String }))
    for (const pairs of [[["a.b", ""], ["a.c", "x"]], [["a.c", "x"], ["a.b", ""]]] as const) {
      assert.deepStrictEqual(valueOf(Nested, pairs), ["a.b validation.empty"])
    }
    assert.deepStrictEqual(valueOf(Nested, [["a.b", ""], ["a.c", ""]]), { a: null })
  })

  it("takes blanks in a time for an empty field", () => {
    assert.deepStrictEqual(valueOf(Schema.NullOr(Schema.String), [["a", "  "], ["a.time", ""]]), { a: null })
  })

  it("keeps an edit in a field whose name is something else in another branch", () => {
    const Delivery = Schema.Union([
      Schema.TaggedStruct("Pickup", { address: Schema.String }),
      Schema.TaggedStruct("Home", { address: Schema.Struct({ street: Schema.String, city: Schema.String }) })
    ])
    const home = (street: string) => ({ _tag: "Home", address: { street, city: "Rome" } })
    assert.deepStrictEqual(valueOf(Delivery, [["a.address.street", "New"]], home("Old")), { a: home("New") })
  })

  it("doesn't take the fields of the branch people left for those of the new one", () => {
    const Answer = Schema.Union([
      Schema.TaggedStruct("Consent", { answer: Schema.Boolean, name: Schema.String }),
      Schema.TaggedStruct("Comment", { answer: Schema.NonEmptyString, name: Schema.String }),
      Schema.TaggedStruct("Vote", { answer: Schema.Boolean })
    ])
    const sent = (drawn: string, tag: string, answer: string): Pairs => [
      ["a._tag", ""],
      ["a._tag", tag],
      ["a._tag.drawn", drawn],
      ["a.answer", answer],
      ["a.name", "Ada"]
    ]
    const left = sent("Consent", "Comment", "on")
    assert.deepStrictEqual(valueOf(Answer, left), ["a.answer validation.empty"])
    assert.deepStrictEqual(draftOf(Answer, left), { a: { _tag: "Comment", answer: "", name: "Ada" } })
    assert.deepStrictEqual(valueOf(Answer, sent("Comment", "Vote", "on")), ["a.answer validation.empty"])
    // `false` was the answer of another branch, not of this one.
    const start = { _tag: "Consent", answer: false, name: "Ada" }
    assert.deepStrictEqual(valueOf(Answer, sent("Comment", "Vote", "on"), start), ["a.answer validation.empty"])
    // The page came back with the new branch, while `initial` is still on the old one.
    const initial = { _tag: "Consent", answer: true, name: "" }
    assert.deepStrictEqual(valueOf(Answer, sent("Comment", "Comment", "on"), initial), {
      a: { _tag: "Comment", answer: "on", name: "Ada" }
    })
  })

  it("leaves no row where a file was taken out", () => {
    const Files = Schema.Struct({ files: Schema.Array(Schema.File), name: Schema.NonEmptyString })
    const posted = read({ schema: Files }, post(["files.0", new File(["x"], "x.txt")], ["name", ""]))
    assert.deepStrictEqual(draftIn(posted), { files: [], name: "" })
    assert.deepStrictEqual(keysIn(posted), { files: [] })
  })

  it("tells apart options that read the same", () => {
    assert.deepStrictEqual(valueOf(Schema.Literals([1, "1"]), [["a", ""], ["a", "1"]], "1"), { a: 1 })
    assert.deepStrictEqual(valueOf(Schema.Literals([1, "1"]), [["a", ""], ["a", "1'"]], 1), { a: "1" })
  })

  it("takes an empty option for a choice", () => {
    assert.deepStrictEqual(valueOf(Schema.Literals(["", "Sea"]), [["a", ""], ["a", "'"]]), { a: "" })
    assert.deepStrictEqual(valueOf(Schema.Literals([" ", "Sea"]), [["a", ""], ["a", " "]]), { a: " " })
    assert.deepStrictEqual(valueOf(Schema.Literals(["", "Sea"]), [["a", ""]], ""), ["a validation.empty"])
  })

  it("keeps a list of choices nobody changed", () => {
    const Tags = Schema.Array(Schema.Literals(["x", "y"]))
    assert.deepStrictEqual(valueOf(Tags, [["a", ""], ["a", "x"], ["a", "y"]], ["y", "x", "x"]), { a: ["y", "x", "x"] })
    assert.deepStrictEqual(valueOf(Tags, [["a", ""], ["a", "x"]], ["y", "x"]), { a: ["x"] })
  })

  it("keeps the required rows left blank", () => {
    const Links = Schema.NonEmptyArray(Schema.String)
    assert.deepStrictEqual(valueOf(Links, [["a.0", ""]]), { a: [""] })
    assert.deepStrictEqual(valueOf(Links, [["a.0", ""], ["a.1", "next"]]), { a: ["", "next"] })
    assert.deepStrictEqual(valueOf(Schema.Tuple([Schema.String, Schema.String]), [["a.0", ""], ["a.1", "b"]]), { a: ["", "b"] })
  })

  it("asks for a box or a choice the page didn't draw", () => {
    const Tags = Schema.Array(Schema.Literals(["x", "y"]))
    assert.deepStrictEqual(valueOf(Schema.Boolean, []), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Tags, []), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a.box", ""]]), { a: false })
    assert.deepStrictEqual(valueOf(Tags, [["a", ""]]), { a: [] })
    assert.deepStrictEqual(valueOf(Schema.Boolean, [], false), { a: false })
    const Flags = Schema.Array(Schema.Boolean)
    assert.deepStrictEqual(valueOf(Flags, []), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Flags, [["a", ""], ["a", "false"]]), { a: [false] })
    // A list of rows with no row sends nothing.
    assert.deepStrictEqual(valueOf(Schema.Array(Schema.Struct({ b: Schema.String })), []), { a: [] })
  })

  it("keeps the params a schema gives to its own message, also on a secret", () => {
    const short = { message: "Too short", key: "a.errors.short", params: { actualValue: 4 } } as const
    const Pin = Schema.Redacted(Schema.String.check(Schema.isMinLength(6, short)))
    const posted = read({ schema: Schema.Struct({ a: Pin }) }, [["a", "1234"], ["a.secret", ""]])
    assert.deepStrictEqual(issuesIn(posted), [{ path: "a", ...short }])
  })

  it("keeps the branch when another one has a secret", () => {
    const Pay = Schema.NullOr(Schema.Union([
      Schema.TaggedStruct("Card", { pin: Schema.Redacted(Schema.String) }),
      Schema.TaggedStruct("Transfer", { iban: Schema.NonEmptyString })
    ]))
    const transfer: Pairs = [["a._tag", ""], ["a._tag", "Transfer"], ["a.iban", ""]]
    assert.deepStrictEqual(valueOf(Pay, transfer), ["a.iban validation.empty"])
    assert.deepStrictEqual(draftOf(Pay, transfer), { a: { _tag: "Transfer", iban: "" } })
    const left: Pairs = [["a._tag", "Transfer"], ["a._tag.drawn", "Card"], ["a.pin", "1234"], ["a.pin.secret", ""]]
    assert.deepStrictEqual(draftOf(Pay, left), { a: { _tag: "Transfer", iban: "" } })
    assert.deepStrictEqual(draftOf(Pay, [["a._tag", "Card"], ["a.pin", "1234"]]), { a: { _tag: "Card", pin: "" } })
  })
})

describe("a post nobody should trust", () => {
  const List = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.String })) })

  it("ignores names out of the schema", () => {
    const posted = read(
      { schema: Contact },
      post(
        ["name", "Ada"], ["age", "1"], ["plan", "Pro"], ["news", "false"],
        ["admin", "true"], ["__proto__.admin", "true"], ["constructor.prototype.admin", "true"],
        ["name.length", "9"], ["", "x"], ["..", "x"]
      )
    )
    assert.deepStrictEqual(posted.ok && posted.value, { name: "Ada", age: 1, plan: "Pro", news: false })
    assert.notProperty({}, "admin")
    assert.deepStrictEqual(Object.keys(draftIn(posted) as object).sort(), ["age", "name", "news", "plan"])
  })

  it("takes only rows that follow the last one", () => {
    const posted = read(
      { schema: List },
      post(
        ["people.0.name", "Ada"], ["people.2.name", "x"], ["people.4294967294.name", "x"],
        ["people.01.name", "x"], ["people.-1.name", "x"], ["people.1.admin", "x"], ["people.length", "9"]
      )
    )
    assert.deepStrictEqual(posted.ok && posted.value, { people: [{ name: "Ada" }] })
  })

  it("takes the last of a name sent twice", () => {
    assert.deepStrictEqual(valueOf(Schema.String, [["a", "one"], ["a", "two"]]), { a: "two" })
    assert.deepStrictEqual(valueOf(Schema.Array(Schema.Literals(["x"])), [["a", "x"], ["a", "x"]]), { a: ["x"] })
  })

  it("refuses a value that isn't an option", () => {
    assert.deepStrictEqual(valueOf(Schema.Literals(["x"]), [["a", "z"]]), ["a validation.not_a_valid"])
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a", "z"]]), ["a validation.not_a_valid"])
    assert.deepStrictEqual(valueOf(Schema.Array(Schema.Literals(["x"])), [["a", "z"]]), ["a.0 validation.not_a_valid"])
  })

  it("takes no answer from a name with an empty or unknown part", () => {
    assert.deepStrictEqual(valueOf(Schema.String, [[".a", "x"], ["a.", "x"], ["a.__proto__", "x"], ["a.b", "x"]]), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Schema.Array(Schema.String), [["a.0.b", "x"]]), { a: [] })
    assert.deepStrictEqual(valueOf(Schema.String, [["a.box", "x"]]), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Schema.String, [["a", ""], ["_tag.drawn", "x"]]), { a: "" })
    const Notes = Schema.NullOr(Schema.Struct({ note: Schema.String, rows: Schema.Array(Schema.String) }))
    assert.deepStrictEqual(valueOf(Notes, [["a.note", ""], ["a.rows.99", "x"]]), { a: null })
    assert.deepStrictEqual(valueOf(Schema.Literals(["9", "09:00"]), [["a", "9"], ["a.time", ""]]), { a: "9" })
    assert.deepStrictEqual(valueOf(Schema.Array(Schema.Literals(["x"])), [["a.99", "x"]]), ["a validation.empty"])
    assert.deepStrictEqual(valueOf(Schema.String, [["a.day.b", "x"]], "Ada"), { a: "Ada" })
    assert.deepStrictEqual(valueOf(Schema.Boolean, [["a.box.b", "x"]], true), { a: true })
  })

  it("never gives the page a value of another type", () => {
    assert.deepStrictEqual(draftOf(Schema.Date, [["a", "oops"]]), {})
    assert.deepStrictEqual(draftOf(Schema.Boolean, [["a", "oops"]]), { a: false })
    assert.deepStrictEqual(draftOf(Schema.Literals(["x"]), [["a", "oops"]]), {})
    assert.deepStrictEqual(valueOf(Schema.Date, [["a", "oops"]]), ["a validation.not_a_valid"])
    for (const field of [Schema.File, Schema.BigInt, Schema.URL]) assert.deepStrictEqual(draftOf(field, [["a", "oops"]]), {})
  })

  it("stops following a recursive schema", () => {
    interface Tree {
      readonly name: string
      readonly child?: Tree
    }
    const Tree = Schema.Struct({
      name: Schema.String,
      child: Schema.optionalKey(Schema.suspend((): Schema.Codec<Tree> => Tree as never))
    })
    const posted = read({ schema: Tree }, post(["name", "a"], [`${"child.".repeat(100)}name`, "b"]))
    assert.deepStrictEqual(posted.ok && posted.value, { name: "a" })
  })

  it("reads a hundred rows, right or wrong", () => {
    const rows = Array.from({ length: 100 }, (_, index) => [`people.${index}.name`, "x"] as const)
    const posted = read({ schema: List }, rows)
    assert.nestedPropertyVal(posted.ok && posted.value, "people.length", 100)
    const Pins = Schema.Array(Schema.Redacted(Schema.NonEmptyString))
    const blanks = Array.from({ length: 100 }, (_, index) => [`a.${index}`, ""] as const)
    assert.deepStrictEqual(valueOf(Pins, blanks), blanks.map(([path]) => `${path} validation.empty`))
  })

  it("doesn't stall on 10,000 wrong rows", () => {
    const Pins = Schema.Array(Schema.Redacted(Schema.NonEmptyString))
    const blanks = Array.from({ length: 10_000 }, (_, index) => [`a.${index}`, ""] as const)
    const before = performance.now()
    assert.strictEqual((valueOf(Pins, blanks) as ReadonlyArray<string>).length, 10_000)
    // It takes about 0.1 s. Comparing every error with every other one takes many times this limit.
    assert.isBelow(performance.now() - before, 3000)
  })
})

describe("rows nobody filled in", () => {
  const schema = Schema.Struct({
    people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, age: Schema.Finite }))
  })
  const row = (index: number, name: string, age: string): Pairs => [
    [`people.${index}.name`, name],
    [`people.${index}.age`, age]
  ]

  it("are errors, unless the form leaves them out", () => {
    const data = post(...row(0, "", ""), ...row(1, "Ada", "36"))
    assert.deepStrictEqual(issuesIn(read({ schema }, data)).map(({ path }) => path), ["people.0.name", "people.0.age"])
    const posted = read({ schema, omitUnfilledRows: "all" }, data)
    assert.deepStrictEqual(posted.ok ? posted.value : issuesIn(posted), { people: [{ name: "Ada", age: 36 }] })
    // The next post counts the rows from the same start.
    assert.deepStrictEqual(draftIn(posted), { people: [{ name: "" }, { name: "Ada", age: 36 }] })
  })

  const leaveOut = (people: Schema.Codec<unknown, unknown>, ...pairs: Pairs) => {
    const posted = read({ schema: Schema.Struct({ people }), omitUnfilledRows: "all" }, pairs)
    return { value: posted.ok ? posted.value : issuesIn(posted) }
  }

  it("empty a list that can be missing, as taking them out by hand does", () => {
    const Named = Schema.Struct({ name: Schema.NonEmptyString })
    for (const list of [Schema.Array(Named), Schema.NonEmptyArray(Named)]) {
      assert.deepStrictEqual(leaveOut(Schema.NullOr(list), ["people.0.name", ""]).value, { people: null })
    }
  })

  it("don't ask again for a secret in them", () => {
    const Member = Schema.Struct({ name: Schema.NonEmptyString, news: Schema.Redacted(Schema.Boolean) })
    const posted = read({ schema: Schema.Struct({ people: Schema.Array(Member) }), omitUnfilledRows: "all" }, [
      ["people.0.name", ""],
      ["people.0.news.box", ""]
    ])
    assert.isTrue(posted.ok)
    assert.deepStrictEqual(issuesIn(posted), [])
  })

  it("don't stop the form for a field the page doesn't draw", () => {
    const Member = Schema.Struct({ name: Schema.NonEmptyString, news: Schema.Boolean })
    assert.deepStrictEqual(leaveOut(Schema.Array(Member), ["people.0.name", ""]).value, { people: [] })
    assert.deepStrictEqual(leaveOut(Schema.Array(Member), ["people.0.name", "Ada"]).value, [
      { path: "people.0.news", key: "validation.empty" }
    ])
  })

  it("stay on the page while another row is wrong", () => {
    const posted = read({ schema, omitUnfilledRows: "all" }, post(...row(0, "", ""), ...row(1, "", "36")))
    assert.deepStrictEqual(issuesIn(posted).map(({ path }) => path), ["people.1.name"])
    assert.deepStrictEqual(draftIn(posted), {
      people: [{ name: "" }, { name: "", age: 36 }]
    })
  })
})
