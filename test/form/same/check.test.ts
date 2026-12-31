// The tests of `test/core/check.test.ts`, on the small form's core.
// Those about secrets, and how to write a time, are still only there: they come here with their modules.
import { assert, describe, it } from "@effect/vitest"
import { Effect, Result, Schema, SchemaGetter } from "effect"
import { pendingDate } from "../../../src/core/date.ts"
import { initDraft, pendingNumber, write } from "./drafts.ts"
import { describe as describeSchema } from "../../../src/core/meta.ts"
import { type FieldError, issuesFor } from "./checks.ts"
import { formatIssue, validatorFor } from "./texts.ts"
import type { Messages, Trans } from "../../../src/core/trans.ts"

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
    // Texts for "empty" are about fields without a message of their own.
    const translated = validatorFor(schema, { "validation.empty": "Inserisci un valore" })({ figure: {} })
    assert.deepStrictEqual(translated, Result.fail([{ path: "figure._tag", message: "Choose a shape" }]))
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

describe("the length of a list", () => {
  const Row = Schema.Struct({ name: Schema.String })
  const rows = (count: number) => Array.from({ length: count }, () => ({ name: "x" }))
  const listed = (list: Schema.Codec<unknown, unknown>, held: unknown, asRows: boolean, trans?: Trans) => {
    const result = issuesFor(Schema.Struct({ list }))(held === undefined ? {} : { list: held })
    return Result.isFailure(result) ? result.failure.map((issue) => formatIssue(issue, trans, asRows)) : []
  }

  it.each([
    ["no rows out of two", Schema.Array(Row).check(Schema.isMinLength(2)), [], "Add at least 2", "Choose at least 2"],
    ["one out of two", Schema.Array(Row).check(Schema.isMinLength(2)), rows(1), "Add 1 more. You need at least 2", "Choose at least 2"],
    ["six, up to five", Schema.Array(Row).check(Schema.isMaxLength(5)), rows(6), "Remove 1. You can have up to 5", "Choose 5 or fewer"],
    ["below two limits", Schema.Array(Row).check(Schema.isBetweenLength(2, 5)), rows(1), "Add 1 more. You need at least 2", "Choose at least 2"],
    ["above two limits", Schema.Array(Row).check(Schema.isBetweenLength(2, 5)), rows(6), "Remove 1. You can have up to 5", "Choose 5 or fewer"],
    ["none out of one", Schema.Array(Row).check(Schema.isMinLength(1)), [], "Add at least 1", "Enter a value"],
    ["an empty list that can't be", Schema.NonEmptyArray(Row), [], "Add at least 1", "Enter a value"],
    ["a missing list", Schema.NonEmptyArray(Row), undefined, "Add at least 1", "Enter a value"],
    ["text", Schema.Array(Schema.String).check(Schema.isMinLength(2)), ["a"], "Add 1 more. You need at least 2", "Choose at least 2"],
    ["options", Schema.Array(Schema.Literals(["a", "b"])).check(Schema.isMinLength(2)), [], "Add at least 2", "Choose at least 2"]
  ] as const)("is about rows only when asked: %s", (_, list, held, asRows, whole) => {
    assert.deepStrictEqual(listed(list, held, true), [{ path: "list", message: asRows }])
    assert.deepStrictEqual(listed(list, held, false), [{ path: "list", message: whole }])
  })

  it("tells a translator how many rows are missing", () => {
    const list = Schema.Array(Row).check(Schema.isMinLength(2))
    assert.deepStrictEqual(listed(list, rows(1), true, keys), [
      { path: "list", message: "validation.rows.minLength {\"minLength\":2,\"missing\":1}" }
    ])
  })

  it("leaves a list of fixed length the error of each value it lacks", () => {
    const pair = Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString])
    const [empty, second] = ["list", "list.1"].map((path) => ({ path, message: "Enter a value" }))
    assert.deepStrictEqual(listed(pair, ["a"], true), [second])
    assert.deepStrictEqual(listed(pair, undefined, true), [empty])
  })

  it("is on the outer list when a row that is a list itself is missing", () => {
    const lines = Schema.NonEmptyArray(Schema.Array(Schema.String))
    assert.deepStrictEqual(listed(lines, [], true), [{ path: "list", message: "Add at least 1" }])
    assert.deepStrictEqual(listed(Schema.NonEmptyArray(Schema.NonEmptyArray(Schema.String)), [[]], true), [
      { path: "list.0", message: "Add at least 1" }
    ])
  })

  it("leaves an emptied row its own error", () => {
    assert.deepStrictEqual(listed(Schema.NonEmptyArray(Schema.String), [undefined], true), [
      { path: "list.0", message: "Enter a value" }
    ])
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
    assert.strictEqual(
      messageAt(schema, { date: "nope" }, "date"),
      "validation.date.missing {\"day\":false,\"month\":true,\"year\":true}"
    )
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
  it("report the empty value as empty", () => {
    const schema = Schema.Struct({ password: Schema.Redacted(NonEmpty255) })
    assert.deepStrictEqual(errorsOf(schema, initDraft(describeSchema(schema))), [
      { path: "password", message: "validation.empty" }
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

describe("dates and times", () => {
  const { DateFromString } = Schema
  const first = Effect.succeed("2024-01-01")
  const omit = { encodingStrategy: "omit" } as const
  const noon = new Date("2027-01-01T12:00:00Z")
  const midnight = new Date("2027-01-01T00:00:00Z")

  it("stops a date that is incomplete or doesn't exist", () => {
    const schema = Schema.Struct({
      alone: DateFromString,
      nullable: Schema.NullOr(DateFromString),
      optional: Schema.optional(DateFromString),
      default: DateFromString.pipe(Schema.withDecodingDefault(first)),
      defaultKey: DateFromString.pipe(Schema.withDecodingDefaultKey(first)),
      secret: Schema.RedactedFromValue(DateFromString),
      wrapped: Schema.Redacted(Schema.String),
      text: Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\d$/)),
      days: Schema.Array(DateFromString)
    })
    const pending = pendingDate({ day: "31", month: "2", year: "2026" })
    const single = Object.keys(schema.fields).filter((key) => key !== "days")
    const draft = { ...Object.fromEntries(single.map((key) => [key, pending])), days: ["2026-01-01", pending] }
    const message = "validation.date.day {\"last\":28}"
    assert.deepStrictEqual(
      errorsOf(schema, draft),
      [...single, "days.1"].map((path) => ({ path, message }))
    )
  })

  it("stops the text of a date that is incomplete or doesn't exist", () => {
    const schemas = {
      alone: DateFromString,
      defaultKey: DateFromString.pipe(Schema.withDecodingDefaultKey(first)),
      omitted: DateFromString.pipe(Schema.withDecodingDefaultKey(first, omit)),
      maybe: Schema.NullOr(DateFromString).pipe(Schema.withDecodingDefaultKey(first))
    }
    for (const [name, born] of Object.entries(schemas)) {
      const message = messageAt(Schema.Struct({ born }), { born: "2024-02-31" }, "born")
      assert.strictEqual(message, "validation.date.day {\"last\":29}", name)
    }
    const schema = Schema.Struct({ born: DateFromString })
    for (const text of ["2024-02-31T00:00:00Z", "2024-05", "12/25/2024"]) {
      assert.match(messageAt(schema, { born: text }, "born") ?? "", /^validation\.date\./, text)
    }
  })

  it("reads a date as the one on screen, and keeps the time it came with", () => {
    const schema = Schema.Struct({ born: DateFromString })
    const instant = (born: string) => valueOf(schema, { born }).born.toISOString()
    assert.strictEqual(instant("2024-1-5"), "2024-01-05T00:00:00.000Z")
    assert.strictEqual(instant("2024-01-01T10:30:00.000Z"), "2024-01-01T10:30:00.000Z")
  })

  it("leaves the text of a date with its own format to its schema", () => {
    const own = (decode: (text: string) => string, encode: (text: string) => string) =>
      Schema.Struct({
        born: Schema.String.pipe(
          Schema.decodeTo(DateFromString, {
            decode: SchemaGetter.transform(decode),
            encode: SchemaGetter.transform(encode)
          })
        )
      })
    const withDay = (text: string) => `${text}-01`
    const month = own(withDay, (text) => text.slice(0, 7))
    const oneWay = own(withDay, (text) => text)
    const italian = own((text) => text.split("/").reverse().join("-"), (text) => text)
    assert.strictEqual(valueOf(month, { born: "2024-05" }).born.toISOString(), "2024-05-01T00:00:00.000Z")
    assert.strictEqual(valueOf(oneWay, { born: "2024-05" }).born.toISOString(), "2024-05-01T00:00:00.000Z")
    assert.strictEqual(valueOf(italian, { born: "25/12/2024" }).born.toISOString(), "2024-12-25T00:00:00.000Z")
  })

  it("says in English what is missing or wrong", () => {
    const schema = Schema.Struct({ born: DateFromString })
    const english = (day: string, month: string, year: string) =>
      errorsOf(schema, { born: pendingDate({ day, month, year }) }, () => undefined)[0]?.message
    assert.strictEqual(english("1", "1", ""), "Enter the year")
    assert.strictEqual(english("", "1", ""), "Enter the day and the year")
    assert.strictEqual(english("", "", ""), "Enter the day, the month and the year")
    assert.strictEqual(english("1", "13", "2026"), "Enter the month as a number from 1 to 12")
    assert.strictEqual(english("1", "1", "26"), "Enter the year with 4 digits")
    assert.strictEqual(english("31", "2", "2026"), "Enter a day from 1 to 28")
  })

  it("lets a message written in the schema win over a pending date", () => {
    const born = pendingDate({ day: "31", month: "2", year: "2026" })
    const schema = Schema.Struct({ born: Schema.NullOr(Schema.String).annotate({ message: "When?" }) })
    assert.deepStrictEqual(errorsOf(schema, { born }), [{ path: "born", message: "When?" }])
  })

  const limited = (check: Parameters<typeof DateFromString.check>[0]) =>
    Schema.Struct({ day: DateFromString.check(check) })
  const refusal = (check: Parameters<typeof limited>[0], day: string, trans?: Trans) =>
    errorsOf(limited(check), { day }, trans)[0]?.message

  it("names the limit a date broke", () => {
    const between = { minimum: midnight, maximum: midnight }
    const exclusive = { ...between, exclusiveMinimum: true, exclusiveMaximum: true }
    const min = (isExclusive: boolean) => `validation.date.min {"minimum":"2027-01-01","isExclusive":${isExclusive}}`
    const max = (isExclusive: boolean) => `validation.date.max {"maximum":"2027-01-01","isExclusive":${isExclusive}}`
    const [before, same, after] = ["2026-12-31", "2027-01-01", "2027-01-02"] as const
    assert.strictEqual(refusal(Schema.isGreaterThanDate(midnight), same), min(true))
    assert.strictEqual(refusal(Schema.isGreaterThanOrEqualToDate(midnight), before), min(false))
    assert.strictEqual(refusal(Schema.isLessThanDate(midnight), same), max(true))
    assert.strictEqual(refusal(Schema.isLessThanOrEqualToDate(midnight), after), max(false))
    assert.strictEqual(refusal(Schema.isBetweenDate(between), before), min(false))
    assert.strictEqual(refusal(Schema.isBetweenDate(between), after), max(false))
    assert.strictEqual(refusal(Schema.isBetweenDate(exclusive), same), min(true))
    assert.strictEqual(refusal(Schema.isBetweenDate({ ...exclusive, minimum: new Date(0) }), same), max(true))
  })

  it("names a day that is accepted", () => {
    const english: Trans = () => undefined
    const [before, same, after] = ["2026-12-31", "2027-01-01", "2027-01-02"] as const
    const above = Schema.isGreaterThanDate(midnight)
    assert.strictEqual(refusal(above, same, english), "Enter a date after 1 January 2027")
    const from = Schema.isGreaterThanOrEqualToDate(midnight)
    assert.strictEqual(refusal(from, before, english), "Enter 1 January 2027 or later")
    assert.strictEqual(refusal(Schema.isLessThanDate(midnight), same, english), "Enter a date before 1 January 2027")
    const until = Schema.isLessThanOrEqualToDate(midnight)
    assert.strictEqual(refusal(until, after, english), "Enter 1 January 2027 or earlier")
    const between = Schema.isBetweenDate({ minimum: midnight, maximum: midnight })
    assert.strictEqual(refusal(between, before, english), "Enter 1 January 2027 or later")
    for (const check of [Schema.isGreaterThanDate(noon), Schema.isGreaterThanOrEqualToDate(noon)]) {
      assert.strictEqual(refusal(check, same, english), "Enter a date after 1 January 2027")
    }
    for (const check of [Schema.isLessThanDate(noon), Schema.isLessThanOrEqualToDate(noon)]) {
      assert.strictEqual(refusal(check, after, english), "Enter 1 January 2027 or earlier")
    }
  })
})

describe("a message the schema writes itself", () => {
  const twice = (tags: ReadonlyArray<string>) => new Set(tags).size === tags.length || "Name each tag once"
  const Fields = Schema.Struct({
    name: Schema.String.check(
      Schema.isMinLength(3, { message: "Too short!", key: "signup.errors.short", params: { least: 3 } })
    ),
    tags: Schema.Array(Schema.String).check(Schema.makeFilter(twice, { key: "signup.errors.twice" })),
    plain: Schema.Array(Schema.String).check(Schema.makeFilter(twice))
  })
  const draft = { name: "A", tags: ["a", "a"], plain: ["a", "a"] }
  const inEnglish = [
    { path: "name", message: "Too short!" },
    { path: "tags", message: "Name each tag once" },
    { path: "plain", message: "Name each tag once" }
  ]

  it("is translated by its key, and stays as it is without one", () => {
    assert.deepStrictEqual(errorsOf(Fields, draft), [
      { path: "name", message: "signup.errors.short {\"least\":3}" },
      { path: "tags", message: "signup.errors.twice" },
      { path: "plain", message: "Name each tag once" }
    ])
  })

  it("stays as it is with a `key` that isn't for errors", () => {
    const Annotated = Schema.Struct({
      name: Schema.String.check(Schema.isMinLength(3, { message: "Too short!", key: "name" }))
    })
    assert.deepStrictEqual(errorsOf(Annotated, { name: "A" }), [{ path: "name", message: "Too short!" }])
  })

  it("stays as it is without a translation", () => {
    assert.deepStrictEqual(errorsOf(Fields, draft, () => undefined), inEnglish)
  })

  it("takes the texts of a dictionary", () => {
    const italian: Messages = {
      "signup.errors.short": ({ least }) => `Almeno ${least} caratteri`,
      "signup.errors.twice": "Scrivi ogni tag una volta"
    }
    const result = validatorFor(Fields, italian)(draft)
    assert.deepStrictEqual(Result.isFailure(result) ? result.failure.map(({ message }) => message) : [], [
      "Almeno 3 caratteri",
      "Scrivi ogni tag una volta",
      "Name each tag once"
    ])
  })

  it("doesn't take the key of a check around it", () => {
    const Zip = Schema.String.check(
      Schema.makeFilter((zip) => zip.length === 5 || "Enter 5 digits")
    )
    const Address = Schema.Struct({ country: Schema.String, zip: Schema.String }).check(
      Schema.makeFilter(({ country, zip }) => {
        if (country !== "US") return "Country not supported"
        const result = Schema.decodeResult(Zip)(zip)
        return Result.isSuccess(result) || { path: ["zip"], issue: result.failure.issue }
      }, { key: "address.errors.country" })
    )
    assert.deepStrictEqual(errorsOf(Address, { country: "US", zip: "12" }), [{ path: "zip", message: "Enter 5 digits" }])
    assert.deepStrictEqual(errorsOf(Address, { country: "FR", zip: "12" }), [
      { path: "", message: "address.errors.country" }
    ])
  })

  it("is translated on the field a check of the whole form points to", () => {
    const Pair = Schema.Struct({ a: Schema.String, b: Schema.String }).check(
      Schema.makeFilter(({ a, b }) => a !== b || { path: ["b"], issue: "Not the same as A" }, {
        key: "pair.errors.same"
      })
    )
    assert.deepStrictEqual(errorsOf(Pair, { a: "x", b: "x" }), [{ path: "b", message: "pair.errors.same" }])
  })
})
