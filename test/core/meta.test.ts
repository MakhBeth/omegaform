import { assert, describe, it, vi } from "@effect/vitest"
import { Effect, Result, Schema, SchemaGetter } from "effect"
import { start } from "../../src/core/form/draft.ts"
import { leafOf, metaOf, nullableOf } from "../../src/core/form/meta.ts"
import { begin } from "../../src/core/form/model.ts"
import { isRequired, kindOf, placesAt } from "../../src/core/form/read.ts"
import type { FieldMeta } from "../../src/core/meta.ts"
import * as Form from "../../src/form/form.ts"
import { metaAt } from "../../src/form/renderer.ts"
import { withSecrets } from "../../src/form/secrets.ts"

type Node = Readonly<Record<string, unknown>>

const NonEmpty255 = Schema.NonEmptyString.check(Schema.isMaxLength(255))

const at = (schema: Schema.Top, path: string, draft?: unknown): Node | undefined => {
  const { form } = withSecrets(Form.fromSpec(Form.make("Example", schema as Schema.Codec<unknown, unknown>).form))
  const [place] = placesAt(form.ast, path, draft)
  if (place === undefined) return undefined
  const { leaves, list, structs } = kindOf(place)
  const meta = metaAt(form, begin(draft), path)
  if (meta !== undefined) return { ...meta }
  const type = structs.length === 0 ? "array" : leaves.length === 0 ? "struct" : "union"
  const [row] = list?.rest ?? []
  return {
    type,
    required: isRequired(place),
    nullable: nullableOf(kindOf(place)),
    ...(row !== undefined && { rest: leafOf(row) }),
    ...(type === "union" && { leaf: leafOf(place) })
  }
}

const expectAt = (schema: Schema.Top, path: string, expected: Readonly<Record<string, unknown>>, draft?: unknown) => {
  const node = at(schema, path, draft)
  assert.isDefined(node, path)
  assert.containSubset(node, expected, path)
}

const fields = {
  a: Schema.NullOr(Schema.String),
  b: Schema.UndefinedOr(Schema.Finite),
  c: Schema.NullishOr(Schema.Finite),
  d: Schema.String,
  e: Schema.Finite,
  f: Schema.Boolean
}

describe("fields", () => {
  it("reads type, required and nullable at every depth", () => {
    const schema = Schema.Struct({
      ...fields,
      struct: Schema.Struct(fields),
      nullableStruct: Schema.NullOr(Schema.Struct(fields))
    })
    const expected = {
      a: { type: "string", required: false, nullable: "null" },
      b: { type: "number", required: false, nullable: "undefined" },
      c: { type: "number", required: false, nullable: "undefined" },
      d: { type: "string", required: false, nullable: false },
      e: { type: "number", required: true, nullable: false },
      f: { type: "boolean", required: true, nullable: false }
    }
    for (const [key, meta] of Object.entries(expected)) {
      expectAt(schema, key, meta)
      expectAt(schema, `struct.${key}`, meta)
      expectAt(schema, `nullableStruct.${key}`, meta)
    }
    expectAt(schema, "nullableStruct", { type: "struct", nullable: "null", required: false })
  })

  it("reads string and number limits", () => {
    const schema = Schema.Struct({
      text: Schema.String.check(Schema.isMinLength(2), Schema.isMaxLength(5)),
      sized: Schema.String.check(Schema.isBetweenLength(3, 4)),
      between: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
      open: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThan(9)),
      closed: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(9))
    })
    expectAt(schema, "text", { type: "string", required: true, minLength: 2, maxLength: 5 })
    expectAt(schema, "sized", { type: "string", required: true, minLength: 3, maxLength: 4 })
    expectAt(schema, "between", { type: "number", integer: true, minimum: 1, maximum: 20 })
    expectAt(schema, "open", { integer: false, exclusiveMinimum: 0, exclusiveMaximum: 9 })
    expectAt(schema, "closed", { minimum: 0, maximum: 9 })
  })

  it("does not require a string that may be empty", () => {
    expectAt(Schema.Struct({ text: Schema.String.check(Schema.isMinLength(0)) }), "text", { required: false, minLength: 0 })
  })

  it("keeps the strongest of repeated limits", () => {
    const schema = Schema.Struct({
      text: Schema.NonEmptyString.check(Schema.isMinLength(0), Schema.isMaxLength(9), Schema.isBetweenLength(0, 20)),
      number: Schema.Number.check(
        Schema.isGreaterThanOrEqualTo(5),
        Schema.isBetween({ minimum: 1, maximum: 10 }),
        Schema.isLessThanOrEqualTo(20)
      )
    })
    expectAt(schema, "text", { required: true, minLength: 1, maxLength: 9 })
    expectAt(schema, "number", { minimum: 5, maximum: 10 })
  })

  it("keeps the open ends of an interval open", () => {
    const schema = Schema.Struct({
      number: Schema.Number.check(
        Schema.isBetween({ minimum: 0, maximum: 1, exclusiveMinimum: true, exclusiveMaximum: true })
      )
    })
    expectAt(schema, "number", { exclusiveMinimum: 0, exclusiveMaximum: 1 })
    assert.notProperty(at(schema, "number"), "minimum")
    assert.notProperty(at(schema, "number"), "maximum")
  })

  it("reads the options of literals, without null", () => {
    const schema = Schema.Struct({
      one: Schema.Literal("x"),
      many: Schema.Literals(["x", "y"]),
      maybe: Schema.NullOr(Schema.Literals([1, 2]))
    })
    expectAt(schema, "one", { type: "select", options: ["x"], required: true })
    expectAt(schema, "many", { type: "select", options: ["x", "y"], required: true })
    expectAt(schema, "maybe", { type: "select", options: [1, 2], required: false, nullable: "null" })
  })

  it("requires a string exactly when the schema refuses an empty one", () => {
    const passthrough = { decode: SchemaGetter.passthrough<string>(), encode: SchemaGetter.passthrough<string>() }
    const schemas = {
      plain: Schema.String,
      nonEmpty: Schema.NonEmptyString,
      trimmed: Schema.Trim.check(Schema.isMinLength(1)),
      decoded: Schema.String.pipe(Schema.decodeTo(Schema.NonEmptyString, passthrough)),
      pattern: Schema.String.check(Schema.isPattern(/@/)),
      uuid: Schema.String.check(Schema.isUUID()),
      custom: Schema.String.check(Schema.makeFilter((text) => text.length > 3 || "Too short")),
      url: Schema.URLFromString,
      number: Schema.NumberFromString,
      date: Schema.DateFromString
    }
    for (const [name, schema] of Object.entries(schemas)) {
      const required = Result.isFailure(Schema.decodeResult(schema)(""))
      expectAt(Schema.Struct({ [name]: schema }), name, { required })
      expectAt(Schema.Struct({ [name]: Schema.Redacted(schema) }), name, { required, secret: {} })
      expectAt(Schema.Struct({ [name]: Schema.RedactedFromValue(schema) }), name, {
        required,
        secret: {}
      })
      expectAt(Schema.Struct({ [name]: Schema.optionalKey(schema) }), name, { required: false })
    }
  })

  it("falls back to the length when the schema can't answer on the spot", () => {
    const slow = {
      decode: SchemaGetter.transformEffect((text: string) => Effect.delay(Effect.succeed(text), "1 second")),
      encode: SchemaGetter.passthrough<string>()
    }
    const throws = Schema.makeFilter((): boolean => {
      throw new Error("boom")
    })
    const schema = Schema.Struct({
      slow: Schema.String.pipe(Schema.decodeTo(Schema.String, slow)),
      throws: Schema.String.check(throws),
      throwsWithLength: Schema.String.check(throws, Schema.isMinLength(1))
    })
    expectAt(schema, "slow", { required: false })
    expectAt(schema, "throws", { required: false })
    expectAt(schema, "throwsWithLength", { required: true })
  })

  it("does not require an optional key that isn't a string", () => {
    const schema = Schema.Struct({ choice: Schema.optionalKey(Schema.Literals(["x", "y"])) })
    expectAt(schema, "choice", { type: "select", required: false, optionalKey: true })
  })

  it("reads the limits inside a group of checks", () => {
    const username = Schema.makeFilterGroup([Schema.isMinLength(3), Schema.isMaxLength(20)])
    expectAt(Schema.Struct({ name: Schema.String.check(username) }), "name", { minLength: 3, maxLength: 20 })
  })

  it("leaves out symbol keys", () => {
    const { ast } = Schema.Struct({ name: Schema.String, [Symbol("hidden")]: Schema.String })
    assert.deepStrictEqual(start(ast), { name: "" })
  })

  it("reads the title of the schema when the one of its key, or of a check, isn't text", () => {
    // Annotations from code without types can hold anything.
    const odd = { title: 5, format: 5 } as {}
    const text = Schema.String.annotate({ title: "Mail", format: "email" })
    const schema = Schema.Struct({
      key: text.annotateKey(odd),
      check: text.check(Schema.isMinLength(2)).annotate(odd),
      none: Schema.String.annotate(odd)
    })
    expectAt(schema, "key", { title: "Mail", format: "email" })
    expectAt(schema, "check", { title: "Mail", format: "email" })
    assert.isUndefined(at(schema, "none")?.["title"])
  })

  it("reads format and title annotations", () => {
    const schema = Schema.Struct({
      email: Schema.String.check(Schema.isPattern(/@/)).annotate({ format: "email", title: "Mail" }),
      maybe: Schema.NullOr(Schema.String.annotate({ title: "Inner" })),
      born: Schema.DateFromString.annotate({ title: "Born" }),
      key: Schema.String.annotate({ title: "Value" }).annotateKey({ title: "Key", format: "email" }),
      choice: Schema.NullOr(Schema.Literals(["x", "y"]).annotate({ title: "Choice" })),
      titled: Schema.Union([Schema.Literal("x").annotate({ title: "X" }), Schema.Literal("y")]),
      maybeEmail: Schema.NullOr(Schema.String).annotate({ format: "email" }),
      plain: Schema.String
    })
    expectAt(schema, "maybeEmail", { format: "email" })
    expectAt(schema, "key", { title: "Key", format: "email" })
    expectAt(schema, "choice", { type: "select", title: "Choice" })
    assert.isUndefined(at(schema, "titled")?.["title"])
    expectAt(schema, "email", { format: "email", title: "Mail" })
    expectAt(schema, "maybe", { title: "Inner" })
    expectAt(schema, "born", { title: "Born" })
    assert.isUndefined(at(schema, "plain")?.["title"])
  })

  it("describes a union by the member that takes any value, not by a literal before it", () => {
    const schema = Schema.Struct({
      count: Schema.Union([Schema.Literal(0), Schema.Int.check(Schema.isGreaterThan(5))]),
      choice: Schema.Union([Schema.Literal(0), Schema.Literal(1)])
    })
    expectAt(schema, "count", { type: "number", integer: true, exclusiveMinimum: 5 })
    expectAt(schema, "choice", { type: "select", options: [0, 1] })
  })

  it("does not require optional keys", () => {
    const schema = Schema.Struct({
      number: Schema.optionalKey(Schema.Int),
      text: Schema.optional(NonEmpty255),
      both: Schema.optionalKey(NonEmpty255).pipe(Schema.withDecodingDefault(Effect.succeed("x"))),
      decoding: NonEmpty255.pipe(Schema.withDecodingDefaultKey(Effect.succeed("x"))),
      height: NonEmpty255
    })
    expectAt(schema, "number", { required: false, optionalKey: true, nullable: false })
    expectAt(schema, "text", { required: false, optionalKey: true, nullable: "undefined" })
    expectAt(schema, "both", { type: "string", required: false, optionalKey: true })
    expectAt(schema, "decoding", { type: "string", required: false, optionalKey: true })
    expectAt(schema, "height", { required: true, optionalKey: false })
  })

  it("marks redacted fields and reads what they hold", () => {
    const schema = Schema.Struct({
      password: Schema.Redacted(NonEmpty255),
      fromValue: Schema.RedactedFromValue(NonEmpty255),
      loose: Schema.Redacted(Schema.String),
      maybe: Schema.NullOr(Schema.Redacted(NonEmpty255)),
      key: Schema.optionalKey(Schema.Redacted(NonEmpty255)),
      plain: Schema.String
    })
    const meta = { type: "string", minLength: 1, maxLength: 255 }
    const secret = { label: undefined }
    expectAt(schema, "password", { ...meta, required: true, secret })
    expectAt(schema, "fromValue", { ...meta, required: true, secret: {} })
    expectAt(schema, "loose", { type: "string", required: false, secret })
    expectAt(schema, "maybe", { ...meta, required: false, nullable: "null", secret })
    expectAt(schema, "key", { ...meta, required: false, optionalKey: true, secret })
    assert.isUndefined(at(schema, "plain")?.["secret"])
  })

  it("reads the label a secret must carry", () => {
    const schema = Schema.Struct({
      pin: Schema.Redacted(Schema.String, { label: "pin" }),
      maybe: Schema.NullOr(Schema.Redacted(Schema.String, { label: "maybe" }))
    })
    expectAt(schema, "pin", { secret: { label: "pin" } })
    expectAt(schema, "maybe", { secret: { label: "maybe" } })
  })
})

describe("secrets around unions", () => {
  it("tells an optional secret from an optional value inside a secret", () => {
    const schema = Schema.Struct({
      inside: Schema.Redacted(Schema.NullOr(Schema.String)),
      both: Schema.NullOr(Schema.Redacted(Schema.NullOr(Schema.String))),
      raw: Schema.RedactedFromValue(Schema.NullOr(Schema.String)),
      other: Schema.NullOr(Schema.Redacted(Schema.UndefinedOr(Schema.String))),
      pin: Schema.NullOr(Schema.Redacted(Schema.Literals(["1", "2"])))
    })
    const secret = {}
    expectAt(schema, "other", { type: "string", secret, nullable: "null" })
    expectAt(schema, "inside", { type: "string", secret, nullable: false })
    expectAt(schema, "both", { type: "string", secret, nullable: "null" })
    expectAt(schema, "raw", { type: "string", secret: {}, nullable: "null" })
    expectAt(schema, "pin", { type: "select", options: ["1", "2"], secret, nullable: "null" })
  })
})

describe("secrets that hold more than one value", () => {
  it("never opens them", () => {
    const card = Schema.Struct({ pin: Schema.String })
    const cards = Schema.Union([Schema.TaggedStruct("A", { pin: Schema.String }), Schema.TaggedStruct("B", {})])
    const schema = Schema.Struct({
      struct: Schema.Redacted(card),
      raw: Schema.RedactedFromValue(card),
      maybe: Schema.NullOr(Schema.Redacted(card)),
      rows: Schema.Redacted(Schema.Array(Schema.String)),
      union: Schema.Redacted(cards),
      rawUnion: Schema.RedactedFromValue(cards),
      mixed: Schema.Union([Schema.Redacted(card), Schema.Struct({ open: Schema.String })])
    })
    for (const path of ["struct", "raw", "maybe", "rows", "union", "rawUnion"]) {
      expectAt(schema, path, { type: "unknown", secret: {} })
      assert.isUndefined(at(schema, `${path}.pin`), path)
    }
    assert.isUndefined(at(schema, "mixed.pin"))
    expectAt(schema, "mixed.open", { type: "string" })
    assert.isUndefined(at(schema, "mixed.open")?.["secret"])
  })
})

describe("records", () => {
  it("has no fields to offer for keys it doesn't know", () => {
    const schema = Schema.Struct({
      scores: Schema.Record(Schema.String, Schema.Finite),
      both: Schema.StructWithRest(Schema.Struct({ name: Schema.String }), [Schema.Record(Schema.String, Schema.String)])
    })
    expectAt(schema, "scores", { type: "unknown" })
    expectAt(schema, "both.name", { type: "string" })
    assert.isUndefined(at(schema, "scores.a"))
    assert.isUndefined(at(schema, "both.other"))
  })
})

describe("transformations", () => {
  it("follows what the form edits, the encoded side", () => {
    const schema = Schema.Struct({
      born: Schema.DateFromString,
      maybeBorn: Schema.NullOr(Schema.DateFromString),
      defaulted: Schema.DateFromString.pipe(Schema.withDecodingDefault(Effect.succeed("2024-01-01"))),
      maybeDefaulted: Schema.NullOr(Schema.DateFromString.pipe(Schema.withDecodingDefault(Effect.succeed("2024-01-01")))),
      date: Schema.Date,
      count: Schema.NumberFromString
    })
    expectAt(schema, "born", { type: "date", encoded: "iso", required: true })
    expectAt(schema, "maybeBorn", { type: "date", encoded: "iso", required: false, nullable: "null" })
    expectAt(schema, "defaulted", { type: "date", encoded: "iso", required: false, optionalKey: true })
    expectAt(schema, "maybeDefaulted", { type: "date", encoded: "iso", required: false })
    expectAt(schema, "date", { type: "date", encoded: "Date" })
    expectAt(schema, "count", { type: "string" })
  })

  it("follows every step of a chained transformation", () => {
    const dateFromBounded = Schema.String.check(Schema.isMaxLength(10)).pipe(
      Schema.decodeTo(Schema.DateFromString, {
        decode: SchemaGetter.passthrough(),
        encode: SchemaGetter.passthrough()
      })
    )
    const numberFromDigits = Schema.Finite.pipe(
      Schema.decodeTo(Schema.NumberFromString, {
        decode: SchemaGetter.transform((n: number) => String(n)),
        encode: SchemaGetter.transform((s: string) => Number(s))
      })
    )
    expectAt(Schema.Struct({ day: dateFromBounded }), "day", { type: "date", encoded: "iso" })
    expectAt(Schema.Struct({ n: numberFromDigits }), "n", { type: "number" })
  })

  it("tells the text of DateFromString however the field is written", () => {
    const text = Effect.succeed("2024-01-01")
    const date = Effect.succeed(new Date("2024-01-01"))
    const omit = { encodingStrategy: "omit" } as const
    const { DateFromString } = Schema
    const maybe = Schema.NullOr(DateFromString)
    const schema = Schema.Struct({
      alone: DateFromString,
      nullable: maybe,
      optional: Schema.optional(DateFromString),
      optionalKey: Schema.optionalKey(DateFromString),
      checked: DateFromString.check(Schema.isGreaterThanDate(new Date(0))),
      secret: Schema.RedactedFromValue(DateFromString),
      default: DateFromString.pipe(Schema.withDecodingDefault(text)),
      defaultKey: DateFromString.pipe(Schema.withDecodingDefaultKey(text)),
      defaultType: DateFromString.pipe(Schema.withDecodingDefaultType(date)),
      defaultTypeKey: DateFromString.pipe(Schema.withDecodingDefaultTypeKey(date)),
      omitDefault: DateFromString.pipe(Schema.withDecodingDefault(text, omit)),
      omitDefaultKey: DateFromString.pipe(Schema.withDecodingDefaultKey(text, omit)),
      omitDefaultType: DateFromString.pipe(Schema.withDecodingDefaultType(date, omit)),
      omitDefaultTypeKey: DateFromString.pipe(Schema.withDecodingDefaultTypeKey(date, omit)),
      maybeDefault: maybe.pipe(Schema.withDecodingDefault(text)),
      maybeDefaultKey: maybe.pipe(Schema.withDecodingDefaultKey(text)),
      maybeDefaultType: maybe.pipe(Schema.withDecodingDefaultType(date)),
      maybeDefaultTypeKey: maybe.pipe(Schema.withDecodingDefaultTypeKey(date)),
      maybeOmitDefaultKey: maybe.pipe(Schema.withDecodingDefaultKey(text, omit))
    })
    for (const key of Object.keys(schema.fields)) expectAt(schema, key, { type: "date", encoded: "iso" })
  })

  it("leaves alone a date with a text format of its own", () => {
    const withDay = SchemaGetter.transform((text: string) => text.length === 7 ? `${text}-01` : text)
    const month = Schema.String.pipe(
      Schema.decodeTo(Schema.DateFromString, {
        decode: withDay,
        encode: SchemaGetter.transform((text: string) => text.slice(0, 7))
      })
    )
    const oneWay = Schema.String.pipe(
      Schema.decodeTo(Schema.DateFromString, { decode: withDay, encode: SchemaGetter.passthrough() })
    )
    const italian = Schema.String.pipe(
      Schema.decodeTo(Schema.DateFromString, {
        decode: SchemaGetter.transform((text: string) => text.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1")),
        encode: SchemaGetter.passthrough()
      })
    )
    const fallback = Schema.withDecodingDefaultKey(Effect.succeed("2024-05"))
    const schema = Schema.Struct({
      month,
      oneWay,
      italian,
      monthDefault: month.pipe(fallback),
      oneWayDefault: oneWay.pipe(fallback)
    })
    for (const key of Object.keys(schema.fields)) expectAt(schema, key, { type: "date", encoded: "string" })
  })

  it("leaves alone a date that shares its field with another text", () => {
    const or = Schema.Union([Schema.DateFromString, Schema.String])
    const schema = Schema.Struct({ or, never: Schema.Union([Schema.DateFromString, Schema.Literal("never")]) })
    expectAt(schema, "or", { type: "date", encoded: "string" })
    expectAt(schema, "never", { type: "date", encoded: "string" })
  })

  it("reads the limits of the source, not of the decoded number", () => {
    const schema = Schema.Struct({
      amount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
        Schema.decodeTo(Schema.Int.check(Schema.isGreaterThan(0)), {
          decode: SchemaGetter.transform((n: number) => n === 0 ? 666 : n),
          encode: SchemaGetter.passthrough()
        })
      )
    })
    expectAt(schema, "amount", { type: "number", integer: true, minimum: 0 })
    assert.notProperty(at(schema, "amount"), "exclusiveMinimum")
  })

  it("reads transformed structs, twice transformed ones and classes", () => {
    const base = Schema.Struct({ name: NonEmpty255, age: Schema.String })
    const once = base.pipe(Schema.decodeTo(Schema.toType(base), {
      decode: SchemaGetter.passthrough(),
      encode: SchemaGetter.passthrough()
    }))
    const twice = once.pipe(Schema.decodeTo(Schema.toType(base), {
      decode: SchemaGetter.passthrough(),
      encode: SchemaGetter.passthrough()
    }))
    class Person extends Schema.Class<Person>("Person")({ name: NonEmpty255, age: Schema.String }) {}
    for (const schema of [base, once, twice, Person]) {
      expectAt(schema, "name", { type: "string", required: true, maxLength: 255 })
      expectAt(schema, "age", { type: "string", required: false })
      expectAt(Schema.Struct({ inner: schema }), "inner.name", { maxLength: 255 })
    }
  })
})

describe("arrays", () => {
  const schema = Schema.Struct({
    tags: Schema.Array(Schema.Literals(["a", "b"])),
    users: Schema.Array(Schema.Struct({ name: NonEmpty255 })),
    some: Schema.NonEmptyArray(Schema.String),
    pair: Schema.Tuple([Schema.String, Schema.Finite]),
    trailing: Schema.TupleWithRest(Schema.Tuple([Schema.String]), [Schema.Finite, Schema.Boolean])
  })

  it("describes rows at any index", () => {
    expectAt(schema, "tags", { type: "array", required: false, rest: { type: "select", options: ["a", "b"] } })
    expectAt(schema, "some", { type: "array", required: true })
    expectAt(schema, "users.7.name", { type: "string", required: true })
    expectAt(schema, "some.0", { type: "string" })
    expectAt(schema, "some.3", { type: "string" })
    expectAt(schema, "pair.1", { type: "number" })
    assert.isUndefined(at(schema, "pair.2"))
    expectAt(schema, "trailing", { type: "unknown" })
    assert.isUndefined(at(schema, "users.name"))
  })
})

describe("tagged unions", () => {
  const pets = Schema.Union([
    Schema.TaggedStruct("A", { a: NonEmpty255, common: NonEmpty255 }),
    Schema.TaggedStruct("B", { b: Schema.Finite, common: Schema.NullOr(Schema.String) })
  ])

  it("offers every tag as a required select", () => {
    expectAt(pets, "_tag", { type: "select", options: ["A", "B"], required: true })
    expectAt(Schema.Struct({ pet: pets }), "pet._tag", { options: ["A", "B"], required: true })
  })

  it("never warns about a tag written as a plain literal", () => {
    const warn = vi.spyOn(console, "warn")
    const legacy = Schema.Struct({ _tag: Schema.Literal("Legacy"), x: Schema.String })
    const root = Schema.Struct({ u: Schema.Union([legacy, Schema.TaggedStruct("New", { x: Schema.String })]) })
    assert.isDefined(at(root, "u.x", { u: { _tag: "Legacy" } }))
    assert.strictEqual(warn.mock.calls.length, 0)
    warn.mockRestore()
  })

  it("requires the fields of a nullable union, but not its tag", () => {
    const schema = Schema.Struct({ name: NonEmpty255, pet: Schema.NullOr(pets) })
    expectAt(schema, "pet._tag", { options: ["A", "B"], required: false, nullable: "null" })
    expectAt(schema, "pet.a", { required: true })
    expectAt(schema, "pet.b", { required: true })
    expectAt(schema, "name", { type: "string", required: true, minLength: 1, maxLength: 255 })
  })

  it("reads a field from the branch the draft is on", () => {
    expectAt(pets, "common", { required: true, nullable: false }, { _tag: "A" })
    expectAt(pets, "common", { required: false, nullable: "null" }, { _tag: "B" })
    assert.isUndefined(at(pets, "b", { _tag: "A" }))
    assert.isUndefined(at(pets, "a", { _tag: "B" }))
    assert.isDefined(at(pets, "a"))
    assert.isDefined(at(pets, "b"))
  })

  it("keeps two unions with the same tags apart", () => {
    const schema = Schema.Struct({
      left: Schema.Union([Schema.TaggedStruct("A", { x: Schema.String }), Schema.TaggedStruct("B", {})]),
      right: Schema.Union([Schema.TaggedStruct("A", { x: Schema.Finite }), Schema.TaggedStruct("B", {})])
    })
    const draft = { left: { _tag: "A" }, right: { _tag: "A" } }
    expectAt(schema, "left.x", { type: "string" }, draft)
    expectAt(schema, "right.x", { type: "number" }, draft)
  })

  it("follows the tag of each row", () => {
    const schema = Schema.Struct({ pets: Schema.Array(pets) })
    const draft = { pets: [{ _tag: "A" }, { _tag: "B" }] }
    assert.isDefined(at(schema, "pets.0.a", draft))
    assert.isUndefined(at(schema, "pets.1.a", draft))
  })

  it("keeps optional keys of nested structs optional in every branch", () => {
    const inner = { number: Schema.optionalKey(Schema.Int), height: NonEmpty255 }
    const schema = Schema.Union([
      Schema.TaggedStruct("one", { a: Schema.Struct({ ...inner, z: NonEmpty255 }) }),
      Schema.TaggedStruct("two", { a: Schema.Struct({ ...inner, y: NonEmpty255 }) })
    ])
    expectAt(schema, "a.number", { required: false })
    for (const path of ["a.height", "a.z", "a.y"]) expectAt(schema, path, { required: true })
  })

  it("reads a tag written as a plain literal", () => {
    const schema = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("A"), a: Schema.String }),
      Schema.Struct({ _tag: Schema.Literals(["B"]), b: Schema.String })
    ])
    expectAt(schema, "_tag", { options: ["A", "B"] })
    assert.isUndefined(at(schema, "a", { _tag: "B" }))
  })
})

describe("other unions", () => {
  it("follows a branch that takes several tags", () => {
    const schema = Schema.Union([
      Schema.Struct({ _tag: Schema.Literals(["A", "B"]), shared: Schema.String }),
      Schema.TaggedStruct("C", { own: Schema.String })
    ])
    expectAt(schema, "_tag", { options: ["A", "B", "C"] })
    assert.isDefined(at(schema, "shared", { _tag: "B" }))
    assert.isUndefined(at(schema, "own", { _tag: "B" }))
    assert.isUndefined(at(schema, "_tag.deeper"))
  })

  it("looks in every branch while the tag is missing", () => {
    const schema = Schema.Union([
      Schema.TaggedStruct("A", { a: Schema.String }),
      Schema.Struct({ plain: Schema.String })
    ])
    assert.isDefined(at(schema, "a", {}))
    assert.isDefined(at(schema, "plain", {}))
  })

  it("picks the array of a union", () => {
    const schema = Schema.Struct({ tags: Schema.Union([Schema.String, Schema.Array(Schema.String)]) })
    expectAt(schema, "tags", { type: "array" })
  })

  it("merges the options of a discriminator that is not _tag", () => {
    const schema = Schema.Struct({
      union: Schema.Union([
        Schema.Struct({ first: Schema.Literal("alpha"), alpha: Schema.String }),
        Schema.Struct({ first: Schema.Literal("beta"), beta: Schema.String })
      ])
    })
    expectAt(schema, "union.first", { type: "select", options: ["alpha", "beta"] })
    assert.isDefined(at(schema, "union.alpha"))
    assert.isDefined(at(schema, "union.beta"))
  })

  it("keeps the plain member of a mixed union", () => {
    const schema = Schema.Struct({ mixed: Schema.Union([Schema.Finite, Schema.Struct({ a: Schema.String })]) })
    expectAt(schema, "mixed", { type: "union", leaf: { type: "number" } })
    expectAt(schema, "mixed.a", { type: "string" })
  })

  it("falls back to the first member, and to unknown", () => {
    const schema = Schema.Struct({
      either: Schema.Union([Schema.String, Schema.Finite]),
      file: Schema.File,
      nothing: Schema.Null
    })
    expectAt(schema, "either", { type: "string" })
    expectAt(schema, "file", { type: "unknown" })
    expectAt(schema, "nothing", { type: "unknown" })
  })
})

describe("recursive schemas", () => {
  interface Comment {
    readonly text: string
    readonly parent: Comment | null
    readonly replies: ReadonlyArray<Comment>
  }
  const Comment = Schema.Struct({
    text: NonEmpty255,
    parent: Schema.NullOr(Schema.suspend((): Schema.Codec<Comment> => Comment)),
    replies: Schema.Array(Schema.suspend((): Schema.Codec<Comment> => Comment))
  })

  it("describes them lazily", () => {
    expectAt(Comment, "replies.0.replies.4.text", { type: "string", required: true })
    expectAt(Comment, "parent.parent.text", { type: "string", required: true })
    expectAt(Comment, "parent", { type: "struct", nullable: "null" })
  })

  it("describes arbitrary JSON without looping", () => {
    assert.isDefined(at(Schema.Struct({ json: Schema.Json }), "json"))
  })
})

describe("lookup", () => {
  it("returns the root for the empty path and nothing for inherited members", () => {
    const schema = Schema.Struct({ name: Schema.String })
    expectAt(schema, "", { type: "struct" })
    for (const path of ["toString", "__proto__", "name.length", "nope"]) assert.isUndefined(at(schema, path))
  })

  it("narrows by type", () => {
    const meta: FieldMeta | undefined = metaOf(Schema.Int.ast)
    if (meta?.type === "number") assert.isTrue(meta.integer)
    else assert.fail("expected a number")
  })
})

describe("enums", () => {
  it("lists the values of an enum", () => {
    const Size = Schema.Enum({ Small: "s", Medium: "m" } as const)
    const schema = Schema.Struct({ size: Size, maybe: Schema.NullOr(Size), sizes: Schema.Array(Size) })
    expectAt(schema, "size", { type: "select", options: ["s", "m"], required: true })
    expectAt(schema, "maybe", { type: "select", options: ["s", "m"], nullable: "null" })
    expectAt(schema, "sizes.0", { type: "select", options: ["s", "m"] })
  })
})
