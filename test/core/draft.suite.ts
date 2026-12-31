import { assert, describe, it } from "@effect/vitest"
import { Effect, Redacted, Result, Schema, SchemaGetter } from "effect"
import { pendingDate, pendingTime } from "../../src/core/date.ts"
import {
  candidate,
  type clear,
  type initDraft,
  pendingNumber,
  pendingText,
  tagAt,
  withoutPending,
  type write
} from "../../src/core/draft.ts"
import { describe as describeSchema } from "../../src/core/meta.ts"
import { get } from "../../src/core/path.ts"

interface Core {
  readonly clear: typeof clear
  readonly initDraft: typeof initDraft
  readonly write: typeof write
}

/** What a draft holds, for any core. */
export const tests = ({ clear, initDraft, write }: Core) => {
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

    it("ignores a default it can only read asynchronously", () => {
      const later = Effect.promise(() => Promise.resolve("x"))
      const schema = Schema.Struct({
        made: Schema.String.pipe(Schema.withConstructorDefault(later)),
        decoded: Schema.optionalKey(Schema.String).pipe(Schema.withDecodingDefault(later))
      })
      assert.deepStrictEqual(draftOf(schema), { made: "" })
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

    it("only copies the parts of the draft that need defaults", () => {
      const root = describeSchema(Schema.Struct({ users: Schema.Array(Schema.Struct({ name: Schema.String })) }))
      const ada = Object.freeze({ name: "Ada" })
      const initial = Object.freeze({ users: Object.freeze([ada, Object.freeze({})]) })
      const draft = initDraft(root, initial)
      assert.deepStrictEqual(draft, { users: [ada, { name: "" }] })
      assert.strictEqual(get(draft, "users.0"), ada)
      assert.strictEqual(initDraft(root, draft), draft)
      assert.strictEqual(candidate(root, draft), draft)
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
        items: Schema.Array(
          Schema.NullOr(Schema.Struct({ a: Schema.NullOr(Schema.String), b: Schema.NullOr(Schema.String) }))
        )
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

    it("keep false and zero as values even when the fields accept null", () => {
      const root = describeSchema(Schema.Struct({
        flag: Schema.NullOr(Schema.Boolean),
        count: Schema.NullOr(Schema.Finite)
      }))
      const draft = write(root, initDraft(root), "flag", false)
      assert.deepStrictEqual(write(root, draft, "count", 0), { flag: false, count: 0 })
    })

    it("remove a key outside the schema when cleared", () => {
      assert.deepStrictEqual(clear(root, { ...full, extra: "x" }, "extra"), full)
    })

    it("empty a list to no rows", () => {
      const root = describeSchema(Schema.Struct({ picks: Schema.Array(Schema.Literals(["a", "b"])) }))
      assert.deepStrictEqual(clear(root, { picks: ["a"] }, "picks"), { picks: [] })
      assert.deepStrictEqual(write(root, { picks: ["a"] }, "picks", null), { picks: [] })
    })

    it("never move the rows after them, also in a tuple of optional elements", () => {
      const root = describeSchema(Schema.Struct({
        pair: Schema.Tuple([Schema.optionalKey(Schema.String), Schema.optionalKey(Schema.String)])
      }))
      assert.deepStrictEqual(clear(root, { pair: ["a", "b"] }, "pair.0"), { pair: [undefined, "b"] })
    })

    it("leave the draft as it is when already empty", () => {
      const root = describeSchema(
        Schema.Struct({ password: Schema.Redacted(Schema.String), tags: Schema.Array(Schema.String) })
      )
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
      assert.deepStrictEqual(initDraft(root), {})
      assert.deepStrictEqual(clear(root, typed, "nick"), { age: 3, patch: "y" })
      assert.deepStrictEqual(clear(root, typed, "age"), { nick: "x", patch: "y" })
      // `null` here asks the server to erase the value, which an absent key doesn't.
      assert.deepStrictEqual(clear(root, typed, "patch"), { nick: "x", age: 3, patch: null })
    })

    it("keep an empty string the schema refuses", () => {
      const schema = Schema.Struct({
        asder2: Schema.Struct({ value: Schema.NonEmptyString.check(Schema.isMaxLength(100)) })
      })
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

    it("completes a whole struct, row or list written at once", () => {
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
      assert.strictEqual(get(draft, "creds.password"), "hunter2")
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

    it("decode what was typed into a secret that shares the union with a struct", () => {
      const schema = Schema.Struct({
        key: Schema.Union([Schema.RedactedFromValue(Schema.String), Schema.Struct({ open: Schema.String })])
      })
      const root = describeSchema(schema)
      const draft = initDraft(root, { key: "abc" })
      assert.strictEqual(get(draft, "key"), "abc")
      assert.strictEqual(Redacted.value(decoded(schema, draft).key as Redacted.Redacted<string>), "abc")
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

  describe("changing branch", () => {
    const Person = Schema.TaggedStruct("Person", { email: Schema.String, contact: Schema.String })
    const Company = Schema.TaggedStruct("Company", {
      email: Schema.String,
      contact: Schema.Struct({ name: Schema.String, phone: Schema.String })
    })
    const Other = Schema.TaggedStruct("Other", { x: Schema.String })
    const root = describeSchema(Schema.Struct({ pet: Schema.NullOr(Schema.Union([Person, Company, Other])) }))
    const person = { pet: { _tag: "Person", email: "e", contact: "c" } }
    const to = (draft: unknown, tag: string) => write(root, draft, "pet._tag", tag)

    it("restarts a field whose type changes, and keeps the others", () => {
      assert.deepStrictEqual(to(person, "Company"), {
        pet: { _tag: "Company", email: "e", contact: { name: "", phone: "" } }
      })
    })

    it("compares the value with the new type, also through a third branch", () => {
      const other = to(person, "Other")
      assert.deepStrictEqual(get(to(other, "Company"), "pet"), {
        _tag: "Company",
        email: "e",
        contact: { name: "", phone: "" },
        x: ""
      })
      assert.strictEqual(get(to(other, "Person"), "pet.contact"), "c")
    })

    /** The field `x` after going from a branch where it is `before` to one where it is `after`. */
    const moved = (before: Schema.Top, after: Schema.Top, x: unknown) => {
      const union = describeSchema(
        Schema.Struct({ u: Schema.Union([Schema.TaggedStruct("A", { x: before }), Schema.TaggedStruct("B", { x: after })]) })
      )
      const draft = write(union, { u: { _tag: "A", x } }, "u._tag", "B")
      return { draft, union, u: get(draft, "u"), x: get(draft, "u.x") }
    }
    const gone = { _tag: "B" }

    it("drops an option the new list doesn't have", () => {
      const [before, after] = [Schema.Literals(["S", "XL"]), Schema.Literals(["S", "M"])]
      assert.deepStrictEqual(moved(before, after, "XL").u, gone)
      assert.strictEqual(moved(before, after, "S").x, "S")
    })

    it("restarts only the inner field that changes type", () => {
      const before = Schema.Struct({ city: Schema.String, code: Schema.String })
      const after = Schema.Struct({ city: Schema.String, code: Schema.Boolean })
      assert.deepStrictEqual(moved(before, after, { city: "Rome", code: "1" }).x, { city: "Rome", code: false })
    })

    it("keeps a value both branches take, whichever member of a union of types it is", () => {
      const TextOrNumber = Schema.Union([Schema.String, Schema.Finite])
      const Mixed = Schema.Union([Schema.Finite, Schema.String.check(Schema.isMinLength(2))])
      const held: ReadonlyArray<readonly [Schema.Top, unknown]> = [
        [TextOrNumber, 3],
        [Schema.NullOr(TextOrNumber), 3],
        [Mixed, "x"],
        [Schema.Union([Schema.String, Schema.Boolean]), true],
        [Schema.Union([Schema.Literal("auto"), Schema.Finite]), "auto"],
        [Schema.Array(TextOrNumber), [1, "a"]]
      ]
      for (const [schema, x] of held) assert.deepStrictEqual(moved(schema, schema, x).x, x)
      assert.deepStrictEqual(moved(Schema.Boolean, TextOrNumber, true).x, "")
      assert.strictEqual(moved(Schema.String, Schema.NullOr(Schema.DateFromString), "hello").x, null)
    })

    it("keeps what is written in a union nobody has chosen a branch of yet", () => {
      const Contact = Schema.Union([
        Schema.Struct({ _tag: Schema.Literal("Home"), email: Schema.String }),
        Schema.Struct({ _tag: Schema.Literal("Work"), email: Schema.String, role: Schema.String })
      ])
      assert.deepStrictEqual(moved(Contact, Contact, { email: "abc" }).x, { email: "abc" })
      assert.deepStrictEqual(moved(Schema.Array(Contact), Schema.Array(Contact), [{ email: "abc" }]).x, [{ email: "abc" }])
      assert.deepStrictEqual(moved(Contact, Contact, { email: 3 }).x, {})
    })

    it("keeps an unfinished time or date through a branch without the field, unless a branch has a date there", () => {
      const At = Schema.Array(Schema.Struct({ at: Schema.NonEmptyString }))
      const through = (last: Schema.Top, at: unknown) => {
        const root = describeSchema(Schema.Union([
          Schema.TaggedStruct("Schedule", { visits: At }),
          Schema.TaggedStruct("WalkIn", {}),
          Schema.TaggedStruct("Last", { visits: last })
        ]))
        const visits = [{ at: "09:00" }, { at }]
        const away = write(root, { _tag: "Schedule", visits }, "_tag", "WalkIn")
        return get(write(root, away, "_tag", "Schedule"), "visits")
      }
      const day = pendingDate({ day: "3", month: "", year: "" })
      assert.deepStrictEqual(through(At, pendingTime("14:")), [{ at: "09:00" }, { at: pendingTime("14:") }])
      assert.deepStrictEqual(through(At, day), [{ at: "09:00" }, { at: day }])
      const [dated, counted] = [Schema.DateFromString, Schema.Finite].map((at) => Schema.Array(Schema.Struct({ at })))
      assert.deepStrictEqual(through(dated!, day), [])
      assert.deepStrictEqual(through(dated!, pendingTime("14:")), [{ at: "09:00" }, { at: pendingTime("14:") }])
      assert.deepStrictEqual(through(counted!, day), [{ at: "09:00" }, { at: day }])
      assert.deepStrictEqual(through(counted!, pendingTime("14:")), [{ at: "09:00" }, { at: pendingTime("14:") }])
    })

    it("gives a struct that stays the inner fields it lacks, in rows too", () => {
      const before = Schema.Struct({ city: Schema.String })
      const after = Schema.Struct({ city: Schema.String, code: Schema.NullOr(Schema.String) })
      assert.deepStrictEqual(moved(before, after, { city: "Rome" }).x, { city: "Rome", code: null })
      assert.deepStrictEqual(moved(Schema.Array(before), Schema.Array(after), [{ city: "Rome" }]).x, [
        { city: "Rome", code: null }
      ])
    })

    it("restarts a list whose rows change type", () => {
      const rows = Schema.Array(Schema.Struct({ name: Schema.String }))
      assert.deepStrictEqual(moved(Schema.Array(Schema.String), rows, ["a", "b"]).x, [])
    })

    it("keeps a list that fits as it is, an empty row included", () => {
      const list = Schema.Array(Schema.Number)
      const value = [42, undefined]
      assert.strictEqual(moved(list, list, value).x, value)
    })

    it("restarts a list with an option that is gone from its default", () => {
      const after = Schema.Array(Schema.Literals(["S", "M"])).pipe(Schema.withConstructorDefault(Effect.succeed(["M" as const])))
      assert.deepStrictEqual(moved(Schema.Array(Schema.String), after, ["XL"]).x, ["M"])
    })

    it("keeps the text of a date only when it is one", () => {
      assert.deepStrictEqual(moved(Schema.String, Schema.DateFromString, "hello").u, gone)
      assert.strictEqual(moved(Schema.String, Schema.DateFromString, "2026-03-27").x, "2026-03-27")
    })

    it("keeps a boolean, and turns text into one", () => {
      assert.strictEqual(moved(Schema.Boolean, Schema.Boolean, true).x, true)
      assert.strictEqual(moved(Schema.String, Schema.Boolean, "yes").x, false)
    })

    it("restarts from null a field that doesn't take it", () => {
      assert.strictEqual(moved(Schema.NullOr(Schema.String), Schema.String, null).x, "")
      assert.isNull(moved(Schema.NullOr(Schema.String), Schema.NullOr(Schema.String), null).x)
    })

    it("keeps an unfinished number only on a number", () => {
      const typed = pendingNumber("1,")
      assert.strictEqual(moved(Schema.Finite, Schema.Finite, typed).x, typed)
      assert.deepStrictEqual(moved(Schema.Finite, Schema.Struct({ text: Schema.NonEmptyString }), typed).x, { text: "" })
    })

    it("never takes an unfinished date for a struct", () => {
      const born = pendingDate({ day: "3", month: "", year: "" })
      const { draft, union, x } = moved(Schema.DateFromString, Schema.Struct({ from: Schema.String }), born)
      assert.deepStrictEqual(x, { from: "" })
      const typed = write(union, draft, "u.x.from", "Rome")
      assert.deepStrictEqual(get(withoutPending(typed), "u.x"), { from: "Rome" })
    })

    it("keeps an unfinished date or time on text only where it was text before", () => {
      const time = pendingTime("14:")
      const born = pendingDate({ day: "3", month: "", year: "" })
      assert.strictEqual(moved(Schema.NonEmptyString, Schema.NonEmptyString, time).x, time)
      assert.strictEqual(moved(Schema.DateFromString, Schema.String, born).x, "")
    })

    it("keeps a union on a branch it knows, or on none, whatever tells its branches apart", () => {
      const inner = Schema.Union([
        Schema.Struct({ _tag: Schema.Literal("C"), c: Schema.String }),
        Schema.Struct({ _tag: Schema.Literal("D"), d: Schema.String })
      ])
      const first = Schema.Union([
        Schema.Struct({ first: Schema.Literal("alpha"), a: Schema.String }),
        Schema.Struct({ first: Schema.Literal("beta"), b: Schema.String })
      ])
      assert.deepStrictEqual(moved(inner, inner, { _tag: "D", d: "x" }).x, { _tag: "D", d: "x" })
      assert.deepStrictEqual(moved(inner, inner, {}).x, {})
      assert.deepStrictEqual(moved(Schema.Unknown, inner, { _tag: "E", d: "x" }).x, {})
      assert.deepStrictEqual(moved(first, first, { first: "beta", b: "x" }).x, { first: "beta", b: "x" })
      assert.deepStrictEqual(moved(Schema.Unknown, first, { first: 1 }).x, {})
    })
  })

  describe("tagAt", () => {
    const Pet = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("Cat"), lives: Schema.Finite }),
      Schema.Struct({ _tag: Schema.Literal("Dog"), breed: Schema.String })
    ])
    const root = describeSchema(Schema.Struct({ pet: Schema.NullOr(Pet) }))

    it("is the branch a union is on, or null", () => {
      assert.isNull(tagAt(root, { pet: null }, "pet"))
      assert.isNull(tagAt(root, { pet: {} }, "pet"))
      assert.deepStrictEqual(tagAt(root, { pet: { _tag: "Dog", breed: "x" } }, "pet"), { _tag: "Dog" })
      assert.deepStrictEqual(tagAt(describeSchema(Pet), { _tag: "Cat" }, ""), { _tag: "Cat" })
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

    it("hold the text in the draft, also when initial brings a Redacted", () => {
      const draft = initDraft(root, { password: Redacted.make("p", { label: "password" }), rows: [{}, { token: "t" }] })
      assert.deepStrictEqual(draft, { password: "p", raw: "", nested: { pin: "" }, rows: [{ token: "" }, { token: "t" }], maybe: null })
    })

    it("keep what is written as it is", () => {
      assert.strictEqual(get(write(root, initDraft(root), "password", "hunter2"), "password"), "hunter2")
    })

    it("decode a nullable value kept inside the Redacted", () => {
      const schema = Schema.Struct({
        nulls: Schema.Redacted(Schema.NullOr(Schema.String)),
        undefs: Schema.Redacted(Schema.UndefinedOr(Schema.String)),
        undefOutNullIn: Schema.UndefinedOr(Schema.Redacted(Schema.NullOr(Schema.String))),
        nullOutUndefIn: Schema.NullOr(Schema.Redacted(Schema.UndefinedOr(Schema.String))),
        nullish: Schema.NullishOr(Schema.Redacted(Schema.String))
      })
      const root = describeSchema(schema)
      const draft = initDraft(root, {
        nulls: Redacted.make(null),
        undefs: Redacted.make(undefined),
        undefOutNullIn: Redacted.make(null),
        nullOutUndefIn: Redacted.make(undefined),
        nullish: null
      })
      assert.deepStrictEqual(draft, {
        nulls: null,
        undefs: undefined,
        undefOutNullIn: null,
        nullOutUndefIn: undefined,
        nullish: null
      })
      const value = decoded(schema, draft)
      assert.deepStrictEqual([Redacted.value(value.nulls), Redacted.value(value.undefs)], [null, undefined])
      assert.isTrue(Redacted.isRedacted(value.undefOutNullIn))
      assert.isNull(Redacted.isRedacted(value.undefOutNullIn) ? Redacted.value(value.undefOutNullIn) : "not-redacted")
      assert.isTrue(Redacted.isRedacted(value.nullOutUndefIn))
      assert.isUndefined(Redacted.isRedacted(value.nullOutUndefIn) ? Redacted.value(value.nullOutUndefIn) : "not-redacted")
      assert.isNull(value.nullish)

      const outer = decoded(
        schema,
        initDraft(root, {
          nulls: Redacted.make("a"),
          undefs: Redacted.make("b"),
          undefOutNullIn: undefined,
          nullOutUndefIn: null,
          nullish: undefined
        })
      )
      assert.isUndefined(outer.undefOutNullIn)
      assert.isNull(outer.nullOutUndefIn)
      assert.isUndefined(outer.nullish)
    })

    it("become a Redacted with the schema's label only for the decoder, and only where the schema wants one", () => {
      const values = { password: "hunter2", raw: "abc", "nested.pin": "1234", "rows.0.token": "t0" }
      const draft = Object.entries(values).reduce(
        (draft, [path, value]) => write(root, draft, path, value),
        initDraft(root, { rows: [{}] })
      )
      const prepared = candidate(root, draft)
      assert.strictEqual(get(prepared, "raw"), "abc")
      assert.strictEqual(get(prepared, "rows.0.token"), "t0")
      assert.strictEqual((get(prepared, "password") as Redacted.Redacted).label, "password")
      assert.strictEqual(Redacted.value(get(prepared, "nested.pin") as Redacted.Redacted), "1234")
      assert.isNull(get(prepared, "maybe"))
      assert.strictEqual(get(draft, "password"), "hunter2")

      const value = decoded(schema, draft)
      assert.strictEqual(Redacted.value(value.password), "hunter2")
      assert.strictEqual(value.password.label, "password")
      assert.strictEqual(Redacted.value(value.raw), "abc")
      assert.strictEqual(Redacted.value(value.nested.pin), "1234")
      assert.strictEqual(Redacted.value(value.rows[0]!.token), "t0")
    })
  })

  describe("withoutPending", () => {
    const born = pendingDate({ day: "31", month: "2", year: "2026" })
    const at = pendingTime("25:00")

    it("leaves out unfinished dates and times at any depth", () => {
      const score = pendingNumber("-")
      assert.deepStrictEqual(
        withoutPending({ name: "Ada", born, at, score, nested: { born, city: "Rome" }, rows: [{ at, id: 1 }], days: ["2026-01-01", born] }),
        { name: "Ada", score, nested: { city: "Rome" }, rows: [{ id: 1 }], days: ["2026-01-01", undefined] }
      )
      assert.isUndefined(withoutPending(born))
    })

    it("gives back a draft without any as it is", () => {
      const draft = { a: "x", score: pendingNumber("-"), at: new Date(0), nested: { rows: [{ b: null }] } }
      assert.strictEqual(withoutPending(draft), draft)
    })
  })
}
