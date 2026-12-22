import { assert, describe, it } from "@effect/vitest"
import { Redacted, Result, Schema, SchemaGetter } from "effect"
import { initDraft, pendingNumber, write } from "../../src/core/draft.ts"
import { describe as describeSchema } from "../../src/core/meta.ts"
import { type FieldError, validatorFor, type Trans } from "../../src/core/validate.ts"

const NonEmpty255 = Schema.NonEmptyString.check(Schema.isMaxLength(255))

// Shows the key and what came with it, so a test sees what reached the translator.
const keys: Trans = (key, params) => params === undefined ? key : `${key} ${JSON.stringify(params)}`

const errorsOf = <T, E>(schema: Schema.Codec<T, E>, draft: unknown, trans: Trans = keys): ReadonlyArray<FieldError> => {
  const result = validatorFor(schema, trans)(draft)
  return Result.isFailure(result) ? result.failure : assert.fail("expected errors")
}

const messageAt = <T, E>(schema: Schema.Codec<T, E>, draft: unknown, path: string): string | undefined =>
  errorsOf(schema, draft).find((error) => error.path === path)?.message

const valueOf = <T, E>(schema: Schema.Codec<T, E>, draft: unknown): T => {
  const result = validatorFor(schema)(draft)
  return Result.isFailure(result) ? assert.fail(JSON.stringify(result.failure)) : result.success
}

/** A draft as a form would hold it after these writes. */
const typed = (schema: Schema.Top, values: Readonly<Record<string, unknown>>, initial?: unknown): unknown => {
  const root = describeSchema(schema)
  return Object.entries(values).reduce(
    (draft, [path, value]) => write(root, draft, path, value),
    initDraft(root, initial)
  )
}

describe("messages", () => {
  it("reports every error at once, each on its path", () => {
    const schema = Schema.Struct({
      name: NonEmpty255,
      score: Schema.Finite,
      nested: Schema.Struct({ city: NonEmpty255 })
    })
    assert.deepStrictEqual(errorsOf(schema, { name: "", score: "-", nested: {} }), [
      { path: "name", message: "validation.empty" },
      { path: "score", message: "validation.number.expected {\"actualValue\":\"-\"}" },
      { path: "nested.city", message: "validation.empty" }
    ])
  })

  it("names what a number field got", () => {
    const schema = Schema.Struct({ score: Schema.Finite, count: Schema.Int })
    const draft = typed(schema, { score: pendingNumber("-"), count: 1.5 })
    assert.strictEqual(messageAt(schema, draft, "score"), "validation.number.expected {\"actualValue\":\"-\"}")
    assert.strictEqual(messageAt(schema, draft, "count"), "validation.integer.expected {\"actualValue\":\"1.5\"}")
  })

  it("asks for a number where the field may be empty", () => {
    const schema = Schema.Struct({
      nullable: Schema.NullOr(Schema.Finite),
      optional: Schema.optional(Schema.Finite),
      limited: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 9 }))),
      wrapped: Schema.NullOr(Schema.Redacted(Schema.Finite)),
      raw: Schema.NullOr(Schema.RedactedFromValue(Schema.Finite)),
      pick: Schema.NullOr(Schema.Literals([1, 2]))
    })
    const text = pendingNumber("-")
    const draft = typed(schema, { nullable: text, optional: text, limited: text, wrapped: text, raw: text, pick: "-" })
    const expected = "validation.number.expected {\"actualValue\":\"-\"}"
    const hidden = "validation.number.expected {\"actualValue\":\"<redacted>\"}"
    assert.deepStrictEqual(errorsOf(schema, draft), [
      { path: "nullable", message: expected },
      { path: "optional", message: expected },
      { path: "limited", message: expected },
      { path: "wrapped", message: hidden },
      { path: "raw", message: hidden },
      { path: "pick", message: "validation.not_a_valid" }
    ])
  })

  it("names the limit a number broke", () => {
    const schema = Schema.Struct({
      atLeast: Schema.Number.check(Schema.isGreaterThanOrEqualTo(3)),
      above: Schema.Number.check(Schema.isGreaterThan(3)),
      notNegative: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
      positive: Schema.Number.check(Schema.isGreaterThan(0)),
      atMost: Schema.Number.check(Schema.isLessThanOrEqualTo(5)),
      below: Schema.Number.check(Schema.isLessThan(5)),
      low: Schema.Number.check(Schema.isBetween({ minimum: 1, maximum: 5 })),
      high: Schema.Number.check(Schema.isBetween({ minimum: 1, maximum: 5, exclusiveMaximum: true }))
    })
    const draft = { atLeast: 1, above: 3, notNegative: -1, positive: 0, atMost: 6, below: 5, low: 0, high: 5 }
    assert.deepStrictEqual(errorsOf(schema, draft), [
      { path: "atLeast", message: "validation.number.min {\"minimum\":3,\"isExclusive\":false}" },
      { path: "above", message: "validation.number.min {\"minimum\":3,\"isExclusive\":true}" },
      { path: "notNegative", message: "validation.number.positive {\"minimum\":0,\"isExclusive\":false}" },
      { path: "positive", message: "validation.number.positive {\"minimum\":0,\"isExclusive\":true}" },
      { path: "atMost", message: "validation.number.max {\"maximum\":5,\"isExclusive\":false}" },
      { path: "below", message: "validation.number.max {\"maximum\":5,\"isExclusive\":true}" },
      { path: "low", message: "validation.number.min {\"minimum\":1,\"isExclusive\":false}" },
      { path: "high", message: "validation.number.max {\"maximum\":5,\"isExclusive\":true}" }
    ])
  })

  it("names the length a string broke", () => {
    const schema = Schema.Struct({
      short: Schema.String.check(Schema.isMinLength(3)),
      long: Schema.String.check(Schema.isMaxLength(2)),
      sizedLow: Schema.String.check(Schema.isBetweenLength(2, 3)),
      sizedHigh: Schema.String.check(Schema.isBetweenLength(2, 3))
    })
    assert.deepStrictEqual(errorsOf(schema, { short: "a", long: "abc", sizedLow: "a", sizedHigh: "abcd" }), [
      { path: "short", message: "validation.string.minLength {\"minLength\":3}" },
      { path: "long", message: "validation.string.maxLength {\"maxLength\":2}" },
      { path: "sizedLow", message: "validation.string.minLength {\"minLength\":2}" },
      { path: "sizedHigh", message: "validation.string.maxLength {\"maxLength\":3}" }
    ])
  })

  it("calls a missing value empty, and a wrong one not valid", () => {
    const schema = Schema.Struct({ name: Schema.String, flag: Schema.Boolean, nothing: Schema.Null })
    assert.deepStrictEqual(errorsOf(schema, { name: undefined, flag: "yes", nothing: 1 }), [
      { path: "name", message: "validation.empty" },
      { path: "flag", message: "validation.not_a_valid {\"type\":\"boolean\"}" },
      { path: "nothing", message: "validation.not_a_valid" }
    ])
  })

  it("tells an email apart wherever its format is written", () => {
    const pattern = Schema.String.check(Schema.isPattern(/@/))
    const schema = Schema.Struct({
      onValue: pattern.annotate({ format: "email" }),
      onKey: pattern.annotateKey({ format: "email" }),
      maybe: Schema.NullOr(pattern).annotate({ format: "email" }),
      other: pattern
    })
    const draft = { onValue: "x", onKey: "x", maybe: "x", other: "x" }
    for (const path of ["onValue", "onKey", "maybe"]) {
      assert.strictEqual(messageAt(schema, draft, path), "validation.email.invalid", path)
    }
    assert.strictEqual(messageAt(schema, draft, "other"), "validation.not_a_valid")
  })

  it("speaks English without a translator, or when it has no text", () => {
    const schema = Schema.Struct({
      name: Schema.NonEmptyString,
      short: Schema.String.check(Schema.isMinLength(3)),
      score: Schema.Finite,
      age: Schema.Number.check(Schema.isGreaterThan(17)),
      color: Schema.Literals(["red", "blue"])
    })
    const draft = { name: "", short: "a", score: "-", age: 3, color: "x" }
    const english = [
      { path: "name", message: "Enter a value" },
      { path: "short", message: "Enter at least 3 characters" },
      { path: "score", message: "Enter a number" },
      { path: "age", message: "Enter a number greater than 17" },
      { path: "color", message: "Choose from red, blue" }
    ]
    const result = validatorFor(schema)(draft)
    assert.deepStrictEqual(Result.isFailure(result) ? result.failure : [], english)
    assert.deepStrictEqual(errorsOf(schema, draft, () => undefined), english)
  })

  it("overrides selected messages with a typed dictionary, leaving the rest in English", () => {
    const schema = Schema.Struct({
      name: Schema.NonEmptyString,
      short: Schema.String.check(Schema.isMinLength(3)),
      score: Schema.Finite
    })
    const result = validatorFor(schema, {
      "validation.empty": "Required",
      "validation.string.minLength": ({ minLength }) => `At least ${minLength} chars`
    })({ name: "", short: "a", score: "-" })
    assert.deepStrictEqual(Result.isFailure(result) ? result.failure : [], [
      { path: "name", message: "Required" },
      { path: "short", message: "At least 3 chars" },
      { path: "score", message: "Enter a number" }
    ])
  })

  it("lets a message written in the schema win", () => {
    const schema = Schema.Struct({
      short: Schema.String.check(Schema.isMinLength(3, { message: "Too short!" })),
      color: Schema.Literals(["red", "blue"]).annotate({ message: "user.custom.message" }),
      needed: Schema.String.annotateKey({ messageMissingKey: "Required!" })
    })
    assert.deepStrictEqual(errorsOf(schema, { short: "a", color: "x" }), [
      { path: "short", message: "Too short!" },
      { path: "color", message: "user.custom.message" },
      { path: "needed", message: "Required!" }
    ])
  })
})

describe("selects", () => {
  const colors = Schema.Literals(["red", "blue", "green"])
  const select = "validation.not_a_valid {\"type\":\"select\",\"message\":\"red, blue, green\"}"

  it("list their options when the value isn't one", () => {
    for (const schema of [colors, Schema.NullOr(colors), Schema.UndefinedOr(colors)]) {
      assert.strictEqual(messageAt(Schema.Struct({ color: schema }), { color: "purple" }, "color"), select)
    }
  })

  it("say the same for an undefined value, and empty for a missing one", () => {
    const schema = Schema.Struct({ color: colors })
    assert.strictEqual(messageAt(schema, { color: undefined }, "color"), select)
    assert.strictEqual(messageAt(schema, {}, "color"), "validation.empty")
  })

  it("list the options of a multiple select", () => {
    const schema = Schema.Struct({ tags: Schema.Array(Schema.Literals(["a", "b", "c"])) })
    assert.strictEqual(
      messageAt(schema, { tags: "not-an-array" }, "tags"),
      "validation.not_a_valid {\"type\":\"multiple\",\"message\":\"a, b, c\"}"
    )
    assert.strictEqual(
      messageAt(schema, { tags: ["a", "x"] }, "tags.1"),
      "validation.not_a_valid {\"type\":\"select\",\"message\":\"a, b, c\"}"
    )
  })
})

describe("a union on none of its branches", () => {
  const Circle = Schema.Struct({ _tag: Schema.Literal("Circle"), radius: Schema.Finite })
  const Square = Schema.Struct({ _tag: Schema.Literal("Square"), side: Schema.Finite })
  const Figure = Schema.Union([Circle, Square])
  const empty = "Enter a value"

  const english = <T, E>(schema: Schema.Codec<T, E>, draft: unknown) => errorsOf(schema, draft, () => undefined)

  it("reports a missing tag on the tag, where its select is", () => {
    assert.deepStrictEqual(english(Schema.Struct({ figure: Figure }), { figure: {} }), [
      { path: "figure._tag", message: empty }
    ])
    assert.deepStrictEqual(english(Schema.Struct({ figure: Schema.NullOr(Figure) }), { figure: {} }), [
      { path: "figure._tag", message: empty }
    ])
    assert.deepStrictEqual(english(Figure, {}), [{ path: "_tag", message: empty }])
    assert.deepStrictEqual(english(Schema.Struct({ rows: Schema.Array(Figure) }), { rows: [{}] }), [
      { path: "rows.0._tag", message: empty }
    ])
  })

  it("lists the tags when the one it has is none of them", () => {
    assert.deepStrictEqual(english(Schema.Struct({ figure: Figure }), { figure: { _tag: "No" } }), [
      { path: "figure._tag", message: "Choose from Circle, Square" }
    ])
  })

  it("lets a message written in the schema win, on the tag too", () => {
    const schema = Schema.Struct({ figure: Figure.annotate({ message: "Choose a shape" }) })
    assert.deepStrictEqual(english(schema, { figure: {} }), [{ path: "figure._tag", message: "Choose a shape" }])
  })

  it("stays on the union when a member has no tag to choose", () => {
    const paths = <T, E>(schema: Schema.Codec<T, E>, draft: unknown) => english(schema, draft).map(({ path }) => path)
    const A = Schema.Struct({ _tag: Schema.Literal("A"), a: Schema.String })
    const untagged = Schema.Struct({ b: Schema.NonEmptyString })
    const optionalTag = Schema.Struct({ _tag: Schema.optionalKey(Schema.Literal("B")), b: Schema.NonEmptyString })
    const orText = Schema.Struct({ figure: Schema.Union([Circle, Square, Schema.String]) })
    assert.deepStrictEqual(paths(orText, { figure: {} }), ["figure"])
    assert.deepStrictEqual(paths(Schema.Struct({ u: Schema.Union([A, untagged]) }), { u: { b: "" } }), ["u.b"])
    assert.deepStrictEqual(paths(Schema.Struct({ u: Schema.Union([A, optionalTag]) }), { u: { b: "" } }), ["u.b"])
  })
})

describe("custom checks", () => {
  it("show the text the check returns", () => {
    const maxLineLength = (max: number) =>
      Schema.makeFilter((value: string) => {
        const tooLong = value.split("\n").find((line) => line.length > max)
        return tooLong === undefined ? undefined : `Line "${tooLong}" exceeds ${max} chars`
      })
    const schema = Schema.Struct({
      height: Schema.NonEmptyString.check(Schema.isMaxLength(100), Schema.isMinLength(10), maxLineLength(20))
    })
    const [error] = errorsOf(schema, { height: "1234567890\n123456789012345678901" })
    assert.strictEqual(error?.path, "height")
    assert.include(error?.message, "exceeds 20 chars")
  })

  it("put a check on a whole struct on the path it names, or make it general", () => {
    const passwords = Schema.Struct({ password: Schema.String, repeat: Schema.String })
    const named = passwords.check(
      Schema.makeFilter((o) => o.password === o.repeat ? undefined : { path: ["repeat"], issue: "Passwords differ" })
    )
    const general = passwords.check(Schema.makeFilter((o) => o.password === o.repeat || "Passwords differ"))
    const draft = { password: "a", repeat: "b" }
    assert.deepStrictEqual(errorsOf(named, draft), [{ path: "repeat", message: "Passwords differ" }])
    assert.deepStrictEqual(errorsOf(general, draft), [{ path: "", message: "Passwords differ" }])
  })
})

describe("decoding", () => {
  it("turns the text of a date into a Date", () => {
    const schema = Schema.Struct({ date: Schema.DateFromString })
    const value = valueOf(schema, typed(schema, { date: "2024-06-01" }))
    assert.instanceOf(value.date, Date)
    assert.include(value.date.toISOString(), "2024-06-01")
    assert.strictEqual(messageAt(schema, { date: "nope" }, "date"), "validation.not_a_valid")
  })

  it("delivers what the schema's own transformation makes", () => {
    const output = Schema.Struct({ amount: Schema.Int.check(Schema.isGreaterThan(0)) })
    const schema = Schema.Struct({ amount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)) }).pipe(
      Schema.decodeTo(output, {
        decode: SchemaGetter.transform((input: { readonly amount: number }) =>
          input.amount === 0 ? { amount: 666 } : input
        ),
        encode: SchemaGetter.passthrough()
      })
    )
    assert.deepStrictEqual(valueOf(schema, { amount: 0 }), { amount: 666 })
    assert.deepStrictEqual(valueOf(schema, { amount: 5 }), { amount: 5 })
    assert.strictEqual(
      messageAt(schema, { amount: -1 }, "amount"),
      "validation.number.positive {\"minimum\":0,\"isExclusive\":false}"
    )
  })

  it("validates a transformed struct", () => {
    const base = Schema.Struct({ a: Schema.NonEmptyString, b: Schema.Finite })
    const schema = base.pipe(
      Schema.decodeTo(base, { decode: SchemaGetter.passthrough(), encode: SchemaGetter.passthrough() })
    )
    assert.deepStrictEqual(errorsOf(schema, initDraft(describeSchema(schema))), [
      { path: "a", message: "validation.empty" },
      { path: "b", message: "validation.empty" }
    ])
    assert.deepStrictEqual(valueOf(schema, { a: "x", b: 1 }), { a: "x", b: 1 })
  })
})

describe("secrets", () => {
  it("decode what was typed into a Redacted", () => {
    class Credentials extends Schema.Class<Credentials>("Credentials")({
      email: NonEmpty255,
      password: Schema.Redacted(NonEmpty255)
    }) {}
    const schema = Schema.Struct({
      email: NonEmpty255,
      password: Schema.Redacted(NonEmpty255),
      loose: Schema.Redacted(Schema.String),
      maybe: Schema.NullOr(Schema.Redacted(NonEmpty255)),
      undefinable: Schema.UndefinedOr(Schema.Redacted(Schema.String)),
      nullish: Schema.NullishOr(Schema.Redacted(Schema.String))
    })
    const value = valueOf(schema, typed(schema, {
      email: "test@test.com",
      password: "secret123",
      loose: "hello",
      undefinable: "hello",
      nullish: "hello"
    }))
    assert.strictEqual(value.email, "test@test.com")
    for (const secret of [value.password, value.loose, value.undefinable, value.nullish]) {
      assert.isTrue(Redacted.isRedacted(secret))
    }
    assert.strictEqual(Redacted.value(value.password), "secret123")
    assert.isNull(value.maybe)
    assert.isTrue(Redacted.isRedacted(valueOf(schema, typed(schema, { email: "a", password: "b", maybe: "c" })).maybe))
    const credentials = valueOf(Credentials, typed(Credentials, { email: "test@test.com", password: "secret" }))
    assert.strictEqual(Redacted.value(credentials.password), "secret")
  })

  it("report what failed on their own path, nested and in rows, with either codec", () => {
    const AtLeast8 = Schema.String.check(Schema.isMinLength(8))
    const schema = Schema.Struct({
      password: Schema.Redacted(AtLeast8),
      raw: Schema.RedactedFromValue(AtLeast8),
      nested: Schema.Struct({ pin: Schema.Redacted(AtLeast8, { label: "pin" }) }),
      rows: Schema.Array(
        Schema.Struct({ token: Schema.Redacted(AtLeast8), rawToken: Schema.RedactedFromValue(AtLeast8) })
      )
    })
    const draft = typed(
      schema,
      { password: "abc", raw: "abc", "nested.pin": "abc", "rows.0.token": "abc", "rows.0.rawToken": "abc" },
      { rows: [{}] }
    )
    const minLength = "validation.string.minLength {\"minLength\":8}"
    assert.deepStrictEqual(errorsOf(schema, draft), [
      { path: "password", message: minLength },
      { path: "raw", message: minLength },
      { path: "nested.pin", message: minLength },
      { path: "rows.0.token", message: minLength },
      { path: "rows.0.rawToken", message: minLength }
    ])
  })

  it("never show what a secret holds", () => {
    const schema = Schema.Struct({ pin: Schema.Redacted(Schema.Int), code: Schema.RedactedFromValue(Schema.Finite) })
    const errors = errorsOf(schema, typed(schema, { pin: 1234.5, code: pendingNumber("99-secret") }))
    assert.deepStrictEqual(errors, [
      { path: "pin", message: "validation.integer.expected {\"actualValue\":\"<redacted>\"}" },
      { path: "code", message: "validation.number.expected {\"actualValue\":\"<redacted>\"}" }
    ])
  })

  it("never show what a secret holds or what keys it has, whatever union it sits in", () => {
    const Open = Schema.Struct({ open: Schema.String })
    const cases: ReadonlyArray<readonly [Schema.Codec<unknown, unknown>, unknown]> = [
      [Schema.Union([Schema.Redacted(Schema.Int), Open]), Redacted.make(123.4)],
      [Schema.Union([Schema.String, Schema.Redacted(Schema.Int)]), Redacted.make(123.4)],
      [Schema.Union([Schema.Array(Schema.RedactedFromValue(Schema.Int)), Open]), [123.4]],
      [Schema.Union([Schema.RedactedFromValue(Schema.Record(Schema.String, Schema.Int)), Open]), { privateKey: 123.4 }]
    ]
    for (const [key, value] of cases) {
      const errors = errorsOf(Schema.Struct({ key }), { key: value })
      assert.isNotEmpty(errors)
      for (const error of errors) {
        assert.notInclude(error.message, "123.4")
        assert.notInclude(error.path, "privateKey")
      }
    }
  })

  it("never show a secret through the other members of its union", () => {
    const Positive = Schema.Int.check(Schema.isGreaterThan(0))
    const Negative = Schema.Int.check(Schema.isLessThan(0))
    const schema = Schema.Struct({
      pin: Schema.Union([Schema.RedactedFromValue(Schema.Int), Schema.Int]),
      keys: Schema.Union([
        Schema.RedactedFromValue(Schema.Record(Schema.String, Positive)),
        Schema.Record(Schema.String, Negative)
      ]),
      code: Schema.Union([Schema.Int, Schema.RedactedFromValue(Schema.Int)])
    })
    const errors = errorsOf(schema, typed(schema, { pin: 123.4, keys: { privateKey: 123.4 }, code: 123.4 }))
    assert.deepStrictEqual([...new Set(errors.map((error) => error.path))], ["pin", "keys", "code"])
    for (const error of errors) assert.notInclude(error.message, "123.4")
    const redacted = "validation.number.expected {\"actualValue\":\"<redacted>\"}"
    assert.deepStrictEqual(
      errorsOf(schema, typed(schema, { pin: pendingNumber("12-"), keys: { a: 1 }, code: pendingNumber("12-") })),
      [{ path: "pin", message: redacted }, { path: "code", message: redacted }]
    )
  })

  it("never show a secret through a member that holds the same field as plain text", () => {
    const schema = Schema.Struct({
      account: Schema.Union([
        Schema.Struct({ keys: Schema.RedactedFromValue(Schema.Record(Schema.String, Schema.Int)) }),
        Schema.Struct({ keys: Schema.Record(Schema.String, Schema.Int) })
      ]),
      pins: Schema.Union([Schema.Array(Schema.RedactedFromValue(Schema.Int)), Schema.Array(Schema.Int)])
    })
    const errors = errorsOf(schema, { account: { keys: { privateKey: 123.4 } }, pins: [123.4] })
    assert.deepStrictEqual([...new Set(errors.map((error) => error.path))], ["account.keys", "pins.0"])
    for (const error of errors) assert.notInclude(error.message, "123.4")
  })

  it("report on the secret's own path whatever fails inside it, with either codec", () => {
    const schema = Schema.Struct({
      card: Schema.RedactedFromValue(Schema.Struct({ pin: Schema.Int })),
      codes: Schema.RedactedFromValue(Schema.Record(Schema.String, Schema.Int))
    })
    const errors = errorsOf(schema, typed(schema, { card: { pin: 1.5 }, codes: { hidden: 2.5 } }))
    assert.deepStrictEqual(errors.map((error) => error.path), ["card", "codes"])
  })

  it("show the text of a custom check, with either codec", () => {
    const Digit = Schema.String.check(Schema.makeFilter((s: string) => /\d/.test(s) || "Must include a digit"))
    const schema = Schema.Struct({ wrapped: Schema.Redacted(Digit), raw: Schema.RedactedFromValue(Digit) })
    assert.deepStrictEqual(errorsOf(schema, typed(schema, { wrapped: "abc", raw: "abc" })), [
      { path: "wrapped", message: "Must include a digit" },
      { path: "raw", message: "Must include a digit" }
    ])
  })

  it("report the empty value as empty", () => {
    const schema = Schema.Struct({ password: Schema.Redacted(NonEmpty255) })
    assert.deepStrictEqual(errorsOf(schema, initDraft(describeSchema(schema))), [
      { path: "password", message: "validation.empty" }
    ])
  })

  it("report a secret that holds a struct on its own path", () => {
    const schema = Schema.Struct({ card: Schema.Redacted(Schema.Struct({ value: Schema.NonEmptyString })) })
    assert.deepStrictEqual(errorsOf(schema, { card: Redacted.make({ value: "" }) }), [
      { path: "card", message: "validation.empty" }
    ])
  })

  it("leave alone a field that is really called value", () => {
    const schema = Schema.Struct({ value: NonEmpty255, inner: Schema.Struct({ value: NonEmpty255 }) })
    assert.deepStrictEqual(errorsOf(schema, { value: "", inner: { value: "" } }), [
      { path: "value", message: "validation.empty" },
      { path: "inner.value", message: "validation.empty" }
    ])
  })
})
