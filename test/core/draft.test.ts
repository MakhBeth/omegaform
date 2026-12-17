import { assert, describe, it } from "@effect/vitest"
import { Effect, Redacted, Result, Schema, SchemaGetter } from "effect"
import { candidate, clear, initDraft, pendingNumber, pendingText, write } from "../../src/core/draft.ts"
import { describe as describeSchema } from "../../src/core/meta.ts"
import { get } from "../../src/core/path.ts"

const NonEmpty255 = Schema.NonEmptyString.check(Schema.isMaxLength(255))
const NonNegative = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))

const draftOf = (schema: Schema.Top, initial?: unknown) => initDraft(describeSchema(schema), initial)

const decode = <T, E>(schema: Schema.Codec<T, E>, draft: unknown) =>
  Schema.decodeUnknownResult(schema)(candidate(describeSchema(schema), draft))

const decoded = <T, E>(schema: Schema.Codec<T, E>, draft: unknown): T => {
  const result = decode(schema, draft)
  if (Result.isFailure(result)) return assert.fail(result.failure.message)
  return result.success
}


describe("initial values", () => {
  it("takes the default the schema declares", () => {
    const schema = Schema.Struct({ name: Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("Bob"))) })
    assert.deepStrictEqual(draftOf(schema), { name: "Bob" })
  })

  it("takes a decoding default", () => {
    const schema = Schema.Struct({
      flag: Schema.optionalKey(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed("on"))),
      key: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("k")))
    })
    assert.deepStrictEqual(draftOf(schema), { flag: "on", key: "k" })
  })

  it("puts a constructor default through the encoding", () => {
    const schema = Schema.Struct({
      born: Schema.DateFromString.pipe(
        Schema.withConstructorDefault(Effect.succeed(new Date("2024-01-01T00:00:00.000Z")))
      ),
      count: Schema.FiniteFromString.pipe(Schema.withConstructorDefault(Effect.succeed(1000)))
    })
    assert.deepStrictEqual(draftOf(schema), { born: "2024-01-01T00:00:00.000Z", count: "1000" })
  })

  it("starts with null or undefined where the schema takes them", () => {
    const schema = Schema.Struct({
      a: Schema.NullOr(Schema.String),
      b: Schema.UndefinedOr(Schema.Finite),
      c: Schema.NullishOr(Schema.String)
    })
    assert.deepStrictEqual(draftOf(schema), { a: null, b: undefined, c: undefined })
  })

  it("starts strings empty and booleans false", () => {
    assert.deepStrictEqual(draftOf(Schema.Struct({ x: Schema.String, y: Schema.Boolean })), { x: "", y: false })
  })

  it("completes a partial constructor default as the schema's own make does", () => {
    const Profile = Schema.Struct({
      name: Schema.String,
      admin: Schema.Boolean.pipe(Schema.withConstructorDefault(Effect.succeed(true)))
    })
    const schema = Schema.Struct({
      profile: Profile.pipe(Schema.withConstructorDefault(Effect.succeed({ name: "Ada" } as typeof Profile.Type)))
    })
    assert.deepStrictEqual(draftOf(schema), { profile: { name: "Ada", admin: true } })
  })

  it("stops a recursive default", () => {
    interface Node {
      readonly label: string
      readonly child?: Node
    }
    const child = Schema.optionalKey(Schema.suspend((): Schema.Codec<Node> => Node))
    // The types keep a constructor default off an optional key, but nothing stops it at runtime.
    const withDefault = Schema.withConstructorDefault(Effect.succeed({ label: "" })) as unknown as (
      schema: typeof child
    ) => typeof child
    const Node: Schema.Codec<Node> = Schema.Struct({ label: Schema.String, child: withDefault(child) })
    const draft = draftOf(Node) as Node
    assert.strictEqual(draft.label, "")
    assert.isTrue(Result.isSuccess(decode(Node, draft)))
  })

  it("stops a recursive default that goes through a list", () => {
    interface Tree {
      readonly name: string
      readonly children?: ReadonlyArray<Tree>
    }
    const children = Schema.optionalKey(Schema.Array(Schema.suspend((): Schema.Codec<Tree> => Tree)))
    const withDefault = Schema.withConstructorDefault(Effect.succeed([{ name: "" }])) as unknown as (
      schema: typeof children
    ) => typeof children
    const Tree: Schema.Codec<Tree> = Schema.Struct({ name: Schema.String, children: withDefault(children) })
    const draft = draftOf(Tree)
    assert.deepStrictEqual(draft, { name: "", children: [{ name: "" }] })
    assert.isTrue(Result.isSuccess(decode(Tree, draft)))
  })

  it("uses a partial default as given where the schema is recursive, since make would never end", () => {
    interface Tree {
      readonly name: string
      readonly children: ReadonlyArray<Tree>
    }
    let calls = 0
    // Endless for `make`; the count only keeps the test from running out of memory when the guard is missing.
    const rows = Effect.sync(() => (calls++ < 50 ? [{}] : []) as unknown as ReadonlyArray<Tree>)
    const Tree: Schema.Codec<Tree> = Schema.Struct({
      name: Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("x"))),
      children: Schema.Array(Schema.suspend((): Schema.Codec<Tree> => Tree)).pipe(Schema.withConstructorDefault(rows))
    })
    assert.deepStrictEqual(draftOf(Tree), { name: "x", children: [] })
    assert.isAtMost(calls, 2)
  })

  it("keeps a recursive default that ends by itself", () => {
    interface Tree {
      readonly name: string
      readonly child: Tree | null
    }
    const Tree: Schema.Codec<Tree> = Schema.Struct({
      name: Schema.String,
      child: Schema.NullOr(Schema.suspend((): Schema.Codec<Tree> => Tree)).pipe(
        Schema.withConstructorDefault(Effect.succeed({ name: "default", child: null }))
      )
    })
    assert.deepStrictEqual(draftOf(Tree), { name: "", child: { name: "default", child: null } })
  })

  it("leaves out numbers, dates, selects and arrays with fixed rows", () => {
    const schema = Schema.Struct({
      n: Schema.Finite,
      d: Schema.DateFromString,
      s: Schema.Literals(["a", "b"]),
      l: Schema.NonEmptyArray(Schema.String),
      u: Schema.Unknown
    })
    assert.deepStrictEqual(draftOf(schema), {})
  })

  it("starts a list empty, a multiple select too, and the empty list decodes", () => {
    const schema = Schema.Struct({
      tags: Schema.Array(Schema.String),
      picks: Schema.Array(Schema.Literals(["a", "b"])),
      maybe: Schema.NullOr(Schema.Array(Schema.String)),
      later: Schema.optionalKey(Schema.Array(Schema.String))
    })
    const draft = draftOf(schema)
    assert.deepStrictEqual(draft, { tags: [], picks: [], maybe: null })
    assert.deepStrictEqual(decoded(schema, draft), { tags: [], picks: [], maybe: null })
  })

  it("keeps the keys initial has, undefined included", () => {
    const schema = Schema.Struct({ x: Schema.String, y: Schema.String, z: Schema.NullOr(Schema.String) })
    assert.deepStrictEqual(draftOf(schema, { x: "preset", z: undefined }), { x: "preset", y: "", z: undefined })
  })

  it("completes initial at every depth, rows included", () => {
    const schema = Schema.Struct({
      address: Schema.Struct({ city: Schema.String, zip: Schema.NullOr(Schema.String) }),
      users: Schema.Array(Schema.Struct({ name: Schema.String, admin: Schema.Boolean }))
    })
    assert.deepStrictEqual(draftOf(schema, { address: { city: "Rome" }, users: [{ name: "Ada" }, {}] }), {
      address: { city: "Rome", zip: null },
      users: [{ name: "Ada", admin: false }, { name: "", admin: false }]
    })
  })

  it("reads transformed structs", () => {
    const schema = Schema.Struct({ name: Schema.String, age: Schema.String })
    const transformed = schema.pipe(
      Schema.decodeTo(schema, { decode: SchemaGetter.passthrough(), encode: SchemaGetter.passthrough() })
    )
    assert.deepStrictEqual(draftOf(transformed), { name: "", age: "" })
  })
})

describe("defaults of a whole form", () => {
  const withDefault = <A>(value: A) => Effect.succeed(value)
  const fields = {
    a: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
    b: Schema.NonEmptyString,
    c: Schema.NonEmptyArray(Schema.String).pipe(
      Schema.withConstructorDefault(Effect.sync(() => ["C", "Non Empty Array"] as const))
    ),
    d: Schema.NonEmptyArray(Schema.Struct({ e: Schema.NonEmptyString })).pipe(
      Schema.withConstructorDefault(Effect.sync(() => [{ e: "default" }] as const))
    ),
    f: Schema.Union([
      Schema.Struct({
        _tag: Schema.Literal("taggo1").pipe(Schema.withConstructorDefault(withDefault("taggo1" as const))),
        g: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
        i: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default")))
      }),
      Schema.Struct({
        _tag: Schema.Literal("taggo2").pipe(Schema.withConstructorDefault(withDefault("taggo2" as const))),
        h: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
        i: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default")))
      })
    ]),
    j: Schema.Finite.pipe(Schema.withConstructorDefault(withDefault(0))),
    k: Schema.Boolean.pipe(Schema.withConstructorDefault(withDefault(true))),
    l: Schema.NullOr(Schema.Union([
      Schema.Struct({ a: NonEmpty255, common: NonEmpty255, _tag: Schema.Literal("A") }),
      Schema.Struct({ b: NonEmpty255, common: NonEmpty255, _tag: Schema.Literal("B") })
    ])),
    m: Schema.Struct({
      n: Schema.NullOr(Schema.Struct({ q: Schema.String })),
      o: Schema.UndefinedOr(Schema.Struct({ q: Schema.String }))
    }),
    p: Schema.NullOr(Schema.Struct({ z: Schema.String })),
    q: Schema.UndefinedOr(Schema.Struct({ z: Schema.String })),
    r: Schema.NullOr(Schema.Struct({
      p: Schema.NullOr(Schema.Struct({ z: Schema.String })),
      r: Schema.UndefinedOr(Schema.Struct({ z: Schema.String }))
    })).pipe(Schema.withConstructorDefault(withDefault(null))),
    s: Schema.NullOr(Schema.Struct({ z: Schema.String })).pipe(Schema.withConstructorDefault(withDefault(null))),
    t: Schema.FiniteFromString.pipe(Schema.withConstructorDefault(withDefault(1000))),
    u: Schema.NullOr(Schema.NonEmptyString),
    v: Schema.UndefinedOr(Schema.NonEmptyString)
  }
  const expected = {
    a: "default",
    b: "",
    c: ["C", "Non Empty Array"],
    d: [{ e: "default" }],
    f: { _tag: "taggo1", g: "default", i: "default" },
    j: 0,
    k: true,
    l: null,
    m: { n: null, o: undefined },
    p: null,
    q: undefined,
    r: null,
    s: null,
    t: "1000",
    u: null,
    v: undefined
  }
  const schema = Schema.Struct(fields)
  class ClassSchema extends Schema.Class<ClassSchema>("ClassSchema")(fields) {}

  it("fills a struct", () => {
    assert.deepStrictEqual(draftOf(schema), expected)
  })

  it("fills a class, also with a filter on it", () => {
    const filtered = ClassSchema.check(
      Schema.makeFilter((form) => form.a === form.b ? undefined : { path: ["a"], issue: "Must match" })
    )
    assert.deepStrictEqual(draftOf(ClassSchema), expected)
    assert.deepStrictEqual(draftOf(filtered), expected)
  })

  it("keeps what initial holds", () => {
    assert.deepStrictEqual(draftOf(schema, { a: "aaaaah" }), { ...expected, a: "aaaaah" })
  })

  const Union = Schema.Union([
    Schema.Struct({
      _tag: Schema.Literal("tag1").pipe(Schema.withConstructorDefault(withDefault("tag1" as const))),
      a: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
      b: schema
    }),
    Schema.Struct({
      _tag: Schema.Literal("tag2"),
      a: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
      b: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(withDefault("default"))),
      c: schema
    })
  ])

  it("fills only the branch with a default tag at the root", () => {
    assert.deepStrictEqual(draftOf(Union), { _tag: "tag1", a: "default", b: expected })
  })

  it("fills the branch initial asks for", () => {
    assert.deepStrictEqual(draftOf(Union, { _tag: "tag2" }), { _tag: "tag2", a: "default", b: "default", c: expected })
  })

  it("starts empty a root union whose tags have no default", () => {
    const schema = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("one"), a: Schema.Struct({ z: Schema.NonEmptyString }) }),
      Schema.Struct({ _tag: Schema.Literal("two"), a: Schema.Struct({ y: Schema.Int }) })
    ])
    assert.deepStrictEqual(draftOf(schema), {})
  })

  it("leaves out the fields of the other branches", () => {
    const schema = Schema.Union([
      Schema.Struct({
        _tag: Schema.Literal("tag1").pipe(Schema.withConstructorDefault(withDefault("tag1" as const))),
        a: Schema.NonEmptyString,
        s: Schema.NullOr(Schema.Finite).pipe(Schema.withConstructorDefault(withDefault(null)))
      }),
      Schema.Struct({ _tag: Schema.Literal("tag2"), b: Schema.NonEmptyString, t: Schema.Finite })
    ])
    assert.deepStrictEqual(draftOf(schema), { _tag: "tag1", a: "", s: null })
  })

  it("honours a default inside the first branch of a root union", () => {
    const schema = Schema.Union([
      Schema.TaggedStruct("A", {
        a: NonEmpty255.pipe(Schema.withConstructorDefault(withDefault("aaaa"))),
        common: NonEmpty255
      }),
      Schema.TaggedStruct("B", { b: Schema.Finite, nullableB: Schema.NullOr(Schema.Finite) })
    ])
    assert.deepStrictEqual(draftOf(schema), { _tag: "A", a: "aaaa", common: "" })
  })

  it("reads the default tag of a transformed branch", () => {
    const member = Schema.Struct({
      _tag: Schema.Literal("option1").pipe(Schema.withConstructorDefault(withDefault("option1" as const))),
      data: Schema.NonEmptyString
    })
    const once = member.pipe(
      Schema.decodeTo(member, { decode: SchemaGetter.passthrough(), encode: SchemaGetter.passthrough() })
    )
    const twice = once.pipe(
      Schema.decodeTo(member, { decode: SchemaGetter.passthrough(), encode: SchemaGetter.passthrough() })
    )
    const schema = Schema.Union([twice, Schema.Struct({ _tag: Schema.Literal("option2"), value: Schema.Finite })])
    assert.deepStrictEqual(draftOf(schema), { _tag: "option1", data: "" })
  })
})

describe("nullable fields", () => {
  it("start null and decode as null", () => {
    const nullable = <S extends Schema.Top>(schema: S) =>
      Schema.NullOr(schema).pipe(Schema.withConstructorDefault(Effect.succeed(null)))
    const schema = Schema.Struct({
      aString: nullable(NonEmpty255),
      bString: nullable(NonEmpty255),
      cStruct: nullable(Schema.Struct({ dString: nullable(NonEmpty255) })),
      cLiteral: nullable(Schema.Literals(["test", "test2"]))
    })
    const draft = draftOf(schema, { aString: null })
    const nulls = { aString: null, bString: null, cStruct: null, cLiteral: null }
    assert.deepStrictEqual(draft, nulls)
    assert.deepStrictEqual(decoded(schema, draft), nulls)
  })

  it("turn null when emptied", () => {
    const schema = Schema.Struct({ aString: Schema.NullOr(NonEmpty255), bString: NonEmpty255 })
    const root = describeSchema(schema)
    const draft = write(root, write(root, initDraft(root), "aString", "x"), "aString", "")
    assert.deepStrictEqual(draft, { aString: null, bString: "" })
    assert.isTrue(Result.isFailure(decode(schema, draft)))
  })
})

describe("nullable and optional structs", () => {
  const schema = Schema.Struct({
    optionId: Schema.NullOr(Schema.String),
    override: Schema.NullOr(Schema.Struct({
      min: Schema.NullOr(NonNegative),
      max: Schema.NullOr(NonNegative),
      readOnly: Schema.NullOr(Schema.Boolean).pipe(Schema.withConstructorDefault(Effect.succeed(null))),
      isInteger: Schema.optional(Schema.NullOr(Schema.Boolean))
    })).pipe(Schema.withConstructorDefault(Effect.succeed(null)))
  })
  const root = describeSchema(schema)

  it("stay null while untouched", () => {
    const draft = initDraft(root)
    assert.deepStrictEqual(draft, { optionId: null, override: null })
    assert.deepStrictEqual(decoded(schema, draft), { optionId: null, override: null })
  })

  it("give their other fields initial values when one is written", () => {
    const draft = write(root, initDraft(root), "override.min", 100)
    const expected = { optionId: null, override: { min: 100, max: null, readOnly: null } }
    assert.deepStrictEqual(draft, expected)
    assert.deepStrictEqual(decoded(schema, draft), expected)
  })

  it("do the same for an optional struct", () => {
    const schema = Schema.Struct({
      address: Schema.optionalKey(Schema.Struct({ city: Schema.NonEmptyString, zip: Schema.NullOr(Schema.String) }))
    })
    const root = describeSchema(schema)
    assert.deepStrictEqual(write(root, initDraft(root), "address.city", "Rome"), {
      address: { city: "Rome", zip: null }
    })
  })

  it("do the same in the rows of an array", () => {
    const schema = Schema.Struct({
      items: Schema.Array(Schema.NullOr(Schema.Struct({ a: Schema.NullOr(Schema.String), b: Schema.NullOr(Schema.String) })))
    })
    const root = describeSchema(schema)
    const draft = write(root, { items: [null, null] }, "items.0.a", "x")
    assert.deepStrictEqual(draft, { items: [{ a: "x", b: null }, null] })
    assert.strictEqual(write(root, draft, "items.0.a", "x"), draft)
  })

  it("never take fields from another branch", () => {
    const schema = Schema.Union([
      Schema.TaggedStruct("A", { a: Schema.NullOr(Schema.String), common: Schema.String }),
      Schema.TaggedStruct("B", { b: Schema.Finite, nullableB: Schema.NullOr(Schema.Finite) })
    ])
    assert.deepStrictEqual(draftOf(schema, { _tag: "B", b: 1 }), { _tag: "B", b: 1, nullableB: null })
  })
})

describe("emptied fields", () => {
  const schema = Schema.Struct({
    nullable: Schema.NullOr(Schema.String),
    undefinable: Schema.UndefinedOr(Schema.Finite),
    optional: Schema.optionalKey(Schema.String),
    text: Schema.String,
    flag: Schema.Boolean,
    count: Schema.Finite,
    scores: Schema.Array(Schema.Finite)
  })
  const root = describeSchema(schema)
  const full = { nullable: "a", undefinable: 1, optional: "b", text: "c", flag: true, count: 2, scores: [1, 2] }
  const { count: _count, optional: _optional, ...withoutKeys } = full
  const cases = {
    nullable: { ...full, nullable: null },
    undefinable: { ...full, undefinable: undefined },
    optional: { ...withoutKeys, count: 2 },
    text: { ...full, text: "" },
    flag: { ...full, flag: false },
    count: { ...withoutKeys, optional: "b" },
    "scores.0": { ...full, scores: [undefined, 2] }
  }

  it("become null, undefined, an absent key or an empty value", () => {
    for (const [path, expected] of Object.entries(cases)) {
      assert.deepStrictEqual(clear(root, full, path), expected, path)
    }
  })

  it("follow the same rule when written empty", () => {
    for (const [path, expected] of Object.entries(cases)) {
      for (const empty of ["", null, undefined]) {
        assert.deepStrictEqual(write(root, full, path, empty), expected, `${path} = ${String(empty)}`)
      }
    }
  })

  it("empty a list to no rows", () => {
    const root = describeSchema(Schema.Struct({ picks: Schema.Array(Schema.Literals(["a", "b"])) }))
    assert.deepStrictEqual(clear(root, { picks: ["a"] }, "picks"), { picks: [] })
    assert.deepStrictEqual(write(root, { picks: ["a"] }, "picks", null), { picks: [] })
  })

  it("never move the rows after them, also in a tuple of optional elements", () => {
    const root = describeSchema(Schema.Struct({ pair: Schema.Tuple([Schema.optionalKey(Schema.String), Schema.optionalKey(Schema.String)]) }))
    assert.deepStrictEqual(clear(root, { pair: ["a", "b"] }, "pair.0"), { pair: [undefined, "b"] })
  })

  it("leave the draft as it is when already empty", () => {
    const root = describeSchema(Schema.Struct({ password: Schema.Redacted(Schema.String), tags: Schema.Array(Schema.String) }))
    const draft = initDraft(root)
    assert.strictEqual(clear(root, draft, "password"), draft)
    assert.strictEqual(clear(root, draft, "tags"), draft)
  })

  it("lose their key when optional and the schema takes undefined, as they started", () => {
    const schema = Schema.Struct({
      nick: Schema.optional(Schema.String),
      age: Schema.optional(Schema.Finite),
      patch: Schema.optionalKey(Schema.NullOr(Schema.String))
    })
    const root = describeSchema(schema)
    const typed = { nick: "x", age: 3, patch: "y" }
    assert.deepStrictEqual(clear(root, typed, "nick"), { age: 3, patch: "y" })
    assert.deepStrictEqual(clear(root, typed, "age"), { nick: "x", patch: "y" })
    // `null` here asks the server to erase the value, which an absent key doesn't.
    assert.deepStrictEqual(clear(root, typed, "patch"), { nick: "x", age: 3, patch: null })
  })

  it("keep an empty string the schema refuses", () => {
    const schema = Schema.Struct({ asder2: Schema.Struct({ value: Schema.NonEmptyString.check(Schema.isMaxLength(100)) }) })
    const draft = draftOf(schema, { asder2: { value: "" } })
    assert.deepStrictEqual(draft, { asder2: { value: "" } })
    assert.isTrue(Result.isFailure(decode(schema, draft)))
  })
})

describe("writing", () => {
  it("returns the same draft when nothing changes", () => {
    const root = describeSchema(Schema.Struct({ name: Schema.String }))
    const draft = { name: "Ada" }
    assert.strictEqual(write(root, draft, "name", "Ada"), draft)
  })

  it("returns the same draft when a secret gets the same text again", () => {
    const root = describeSchema(Schema.Struct({ password: Schema.Redacted(Schema.String) }))
    const draft = write(root, initDraft(root), "password", "hunter2")
    assert.strictEqual(write(root, draft, "password", "hunter2"), draft)
  })

  it("creates a missing struct as a struct, also when its key looks like a row", () => {
    const schema = Schema.Struct({ field: Schema.NullOr(Schema.Struct({ "0": Schema.String, name: Schema.String })) })
    const root = describeSchema(schema)
    const draft = write(root, initDraft(root), "field.0", "ok")
    assert.deepStrictEqual(draft, { field: { "0": "ok", name: "" } })
    assert.deepStrictEqual(decoded(schema, draft), { field: { "0": "ok", name: "" } })
  })

  it("completes a whole struct written at once and wraps its secrets", () => {
    const schema = Schema.Struct({
      creds: Schema.Struct({ user: Schema.String, password: Schema.Redacted(Schema.String), note: Schema.String }),
      range: Schema.NullOr(Schema.Struct({ min: Schema.NullOr(Schema.Finite), max: Schema.NullOr(Schema.Finite) })),
      rows: Schema.Array(Schema.Struct({ token: Schema.RedactedFromValue(Schema.String), on: Schema.Boolean }))
    })
    const root = describeSchema(schema)
    const draft = [
      ["creds", { user: "a", password: "hunter2" }],
      ["range", { min: 1 }],
      ["rows", [{ token: "t" }]]
    ].reduce((draft, [path, value]) => write(root, draft, path as string, value), initDraft(root))
    assert.isTrue(Redacted.isRedacted(get(draft, "creds.password")))
    assert.isTrue(Redacted.isRedacted(get(draft, "rows.0.token")))
    assert.strictEqual(get(draft, "creds.note"), "")
    assert.deepStrictEqual(get(draft, "range"), { min: 1, max: null })
    assert.strictEqual(get(draft, "rows.0.on"), false)
    const value = decoded(schema, draft)
    assert.deepStrictEqual([value.creds.note, value.range], ["", { min: 1, max: null }])
    assert.strictEqual(Redacted.value(value.rows[0]!.token), "t")
  })
})

describe("tagged unions", () => {
  const Pet = Schema.Union([
    Schema.TaggedStruct("Dog", { name: Schema.String, good: Schema.Boolean }),
    Schema.TaggedStruct("Cat", { name: Schema.String, lives: Schema.Finite, indoor: Schema.NullOr(Schema.Boolean) })
  ])
  const Owner = Schema.Struct({ pet: Pet })

  it("start on the first branch whose tag has a default, at the root and nested", () => {
    assert.deepStrictEqual(draftOf(Pet), { _tag: "Dog", name: "", good: false })
    assert.deepStrictEqual(draftOf(Owner), { pet: { _tag: "Dog", name: "", good: false } })
  })

  it("start on the branch initial names", () => {
    assert.deepStrictEqual(draftOf(Pet, { _tag: "Cat" }), { _tag: "Cat", name: "", indoor: null })
    assert.deepStrictEqual(draftOf(Owner, { pet: { _tag: "Cat", name: "Tom" } }), {
      pet: { _tag: "Cat", name: "Tom", indoor: null }
    })
  })

  it("complete initial without a tag on the default branch", () => {
    assert.deepStrictEqual(draftOf(Pet, { name: "Rex" }), { _tag: "Dog", name: "Rex", good: false })
  })

  it("start null when nullable", () => {
    assert.deepStrictEqual(draftOf(Schema.Struct({ pet: Schema.NullOr(Pet) })), { pet: null })
  })

  it("keep a secret closed before a branch is chosen, and in a branch left behind", () => {
    const Choice = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("A"), pin: Schema.RedactedFromValue(Schema.String) }),
      Schema.Struct({ _tag: Schema.Literal("B"), note: Schema.String })
    ])
    const root = describeSchema(Schema.Struct({ choice: Choice }))
    const early = initDraft(root, { choice: { pin: "secret" } })
    assert.isTrue(Redacted.isRedacted(get(early, "choice.pin")))
    const onB = write(root, initDraft(root, { choice: { _tag: "B", note: "" } }), "choice.pin", "secret")
    assert.isTrue(Redacted.isRedacted(get(onB, "choice.pin")))
    assert.isTrue(Redacted.isRedacted(get(write(root, onB, "choice._tag", "A"), "choice.pin")))
    const Tagged = Schema.Union([
      Schema.TaggedStruct("B", { note: Schema.String }),
      Schema.TaggedStruct("A", { pin: Schema.RedactedFromValue(Schema.String) })
    ])
    const tagged = describeSchema(Schema.Struct({ choice: Tagged }))
    assert.isTrue(Redacted.isRedacted(get(initDraft(tagged, { choice: { pin: "secret" } }), "choice.pin")))
  })

  it("keep closed a secret that shares the union with a struct", () => {
    const schema = Schema.Struct({
      key: Schema.Union([Schema.RedactedFromValue(Schema.String), Schema.Struct({ open: Schema.String })])
    })
    const root = describeSchema(schema)
    assert.isTrue(Redacted.isRedacted(get(initDraft(root, { key: "abc" }), "key")))
    assert.isTrue(Redacted.isRedacted(get(write(root, initDraft(root, { key: { open: "" } }), "key", "abc"), "key")))
  })

  it("empty as a whole when their tag is emptied and they can be empty", () => {
    const schema = Schema.Struct({ pet: Schema.NullOr(Pet), later: Schema.optionalKey(Pet) })
    const root = describeSchema(schema)
    const draft = { pet: { _tag: "Dog", name: "Rex", good: true }, later: { _tag: "Cat", name: "Tom", indoor: null } }
    assert.deepStrictEqual(clear(root, draft, "pet._tag"), { pet: null, later: draft.later })
    assert.deepStrictEqual(write(root, draft, "later._tag", null), { pet: draft.pet })
    assert.deepStrictEqual(decoded(schema, clear(root, clear(root, draft, "pet._tag"), "later._tag")), { pet: null })
  })

  it("fill the fields of the new branch when the tag changes, and keep the others", () => {
    const root = describeSchema(Owner)
    const draft = write(root, { pet: { _tag: "Dog", name: "Rex", good: true } }, "pet._tag", "Cat")
    assert.deepStrictEqual(draft, { pet: { _tag: "Cat", name: "Rex", good: true, indoor: null } })
    assert.deepStrictEqual(decoded(Owner, write(root, draft, "pet.lives", 9)), {
      pet: { _tag: "Cat", name: "Rex", lives: 9, indoor: null }
    })
  })

  it("stop when the first branch holds the union itself", () => {
    type Expr = { readonly _tag: "Not"; readonly inner: Expr } | { readonly _tag: "Lit"; readonly value: boolean }
    const Expr: Schema.Codec<Expr> = Schema.Union([
      Schema.TaggedStruct("Not", { inner: Schema.suspend((): Schema.Codec<Expr> => Expr) }),
      Schema.TaggedStruct("Lit", { value: Schema.Boolean })
    ])
    const root = describeSchema(Expr)
    assert.deepStrictEqual(initDraft(root), { _tag: "Not" })
    assert.deepStrictEqual(write(root, { _tag: "Lit", value: true }, "_tag", "Not"), { _tag: "Not", value: true })
    assert.deepStrictEqual(
      write(root, { _tag: "Not", inner: { _tag: "Lit", value: false } }, "inner._tag", "Not"),
      { _tag: "Not", inner: { _tag: "Not", value: false } }
    )
  })
})

describe("fields named after a member of Object", () => {
  const own = (value: unknown, key: string): unknown => Object.getOwnPropertyDescriptor(value, key)?.value

  it("are own keys of the draft, which keeps its prototype", () => {
    const root = describeSchema(Schema.Struct({ ["__proto__"]: Schema.Struct({ x: Schema.String }) }))
    for (const draft of [initDraft(root), initDraft(root, JSON.parse('{"__proto__": {}}'))]) {
      assert.deepStrictEqual(own(draft, "__proto__"), { x: "" })
      assert.strictEqual(Object.getPrototypeOf(draft), Object.prototype)
    }
  })

  it("reach the decoder as own keys", () => {
    const root = describeSchema(Schema.Struct({ ["__proto__"]: Schema.Finite }))
    const sent = candidate(root, write(root, initDraft(root), "__proto__", pendingNumber("-")))
    assert.strictEqual(own(sent, "__proto__"), "-")
    assert.strictEqual(Object.getPrototypeOf(sent), Object.prototype)
  })
})

describe("optional keys", () => {
  interface Tree {
    readonly name: string
    readonly child?: Tree
  }
  const Tree: Schema.Codec<Tree> = Schema.Struct({
    name: Schema.String,
    child: Schema.optionalKey(Schema.suspend((): Schema.Codec<Tree> => Tree))
  })

  it("stay out of the draft, which then decodes", () => {
    const schema = Schema.Struct({
      nick: Schema.optionalKey(Schema.NonEmptyString),
      address: Schema.optionalKey(Schema.Struct({ city: Schema.NonEmptyString })),
      tree: Schema.optionalKey(Tree)
    })
    assert.deepStrictEqual(draftOf(schema), {})
    assert.deepStrictEqual(decoded(schema, draftOf(schema)), {})
    assert.deepStrictEqual(draftOf(Tree), { name: "" })
  })

  it("take their default when they have one", () => {
    const schema = Schema.Struct({
      name: Schema.String.pipe(Schema.optionalKey, Schema.withConstructorDefault(Effect.succeed("anon")))
    })
    assert.deepStrictEqual(draftOf(schema), { name: "anon" })
  })
})

describe("numbers being typed", () => {
  const schema = Schema.Struct({ score: Schema.Finite, scores: Schema.Array(Schema.Finite), label: Schema.String })
  const root = describeSchema(schema)

  it("reach the decoder as text, which it refuses", () => {
    assert.deepStrictEqual(candidate(root, { score: pendingNumber("-") }), { score: "-" })
    assert.deepStrictEqual(candidate(root, { scores: [1, pendingNumber("1,")] }), { scores: [1, "1,"] })
    assert.isTrue(Result.isFailure(decode(schema, { score: pendingNumber("-"), scores: [], label: "" })))
  })

  it("are read back as text on number fields only", () => {
    assert.strictEqual(pendingText(root, { score: pendingNumber("-") }, "score"), "-")
    assert.strictEqual(pendingText(root, { scores: [pendingNumber("2.")] }, "scores.0"), "2.")
    assert.isUndefined(pendingText(root, { score: 3 }, "score"))
    assert.isUndefined(pendingText(root, { label: pendingNumber("-") }, "label"))
  })

  it("leave alone values that only look like one", () => {
    const schema = Schema.Struct({
      look: Schema.TaggedStruct("PendingNumber", { text: Schema.String }),
      when: Schema.Date,
      any: Schema.Unknown
    })
    const draft = { look: { _tag: "PendingNumber" as const, text: "-" }, when: new Date(0), any: pendingNumber("x") }
    const prepared = candidate(describeSchema(schema), draft)
    assert.deepStrictEqual(prepared, draft)
    assert.strictEqual(get(prepared, "when"), draft.when)
    assert.deepStrictEqual(decoded(schema, draft), draft)
  })
})

describe("secrets", () => {
  const schema = Schema.Struct({
    password: Schema.Redacted(NonEmpty255, { label: "password" }),
    raw: Schema.RedactedFromValue(NonEmpty255),
    nested: Schema.Struct({ pin: Schema.Redacted(Schema.String) }),
    rows: Schema.Array(Schema.Struct({ token: Schema.RedactedFromValue(Schema.String) })),
    maybe: Schema.NullOr(Schema.Redacted(Schema.String))
  })
  const root = describeSchema(schema)
  const paths = ["password", "raw", "nested.pin", "rows.0.token", "rows.1.token"]

  it("hold a Redacted in the draft from the start", () => {
    const draft = initDraft(root, { rows: [{}, { token: "t" }] })
    for (const path of paths) assert.isTrue(Redacted.isRedacted(get(draft, path)), path)
    assert.strictEqual(Redacted.value(get(draft, "rows.1.token") as Redacted.Redacted), "t")
    assert.isNull(get(draft, "maybe"))
  })

  it("wrap what is written", () => {
    const draft = write(root, initDraft(root), "password", "hunter2")
    assert.isTrue(Redacted.isRedacted(get(draft, "password")))
    assert.strictEqual(Redacted.value(get(draft, "password") as Redacted.Redacted), "hunter2")
  })

  it("open for the decoder only where the schema wants the bare value", () => {
    const values = { password: "hunter2", raw: "abc", "nested.pin": "1234", "rows.0.token": "t0" }
    const draft = Object.entries(values).reduce(
      (draft, [path, value]) => write(root, draft, path, value),
      initDraft(root, { rows: [{}] })
    )
    const prepared = candidate(root, draft)
    assert.strictEqual(get(prepared, "raw"), "abc")
    assert.strictEqual(get(prepared, "rows.0.token"), "t0")
    assert.isTrue(Redacted.isRedacted(get(prepared, "password")))

    const value = decoded(schema, draft)
    assert.strictEqual(Redacted.value(value.password), "hunter2")
    assert.strictEqual(value.password.label, "password")
    assert.strictEqual(Redacted.value(value.raw), "abc")
    assert.strictEqual(Redacted.value(value.nested.pin), "1234")
    assert.strictEqual(Redacted.value(value.rows[0]!.token), "t0")
  })
})
