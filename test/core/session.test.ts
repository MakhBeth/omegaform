import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Redacted, Schema } from "effect"
import { describe as describeSchema } from "../../src/core/meta.ts"
import {
  changeField,
  clearSession,
  leaveField,
  decoderFor,
  resetSession,
  type Session,
  startSession,
  trySubmit,
  visibleErrors
} from "../../src/core/session.ts"
import { type FieldError, validatorFor } from "../../src/core/validate.ts"

const Text = Schema.String.check(Schema.isMinLength(2))
const Pair = Schema.Struct({ a: Text, b: Text })

const form = <T, E>(schema: Schema.Codec<T, E>) => {
  const root = describeSchema(schema)
  const validate = validatorFor(schema)
  let runs = 0
  const decoder = decoderFor((draft) => {
    runs++
    return validate(draft)
  })
  return {
    decoder,
    runs: () => runs,
    start: (initial?: unknown) => startSession(root, initial),
    change: (session: Session, path: string, value: unknown) => changeField(root, decoder, session, path, value),
    leave: (session: Session, path: string) => leaveField(decoder, session, path),
    submit: (session: Session) => trySubmit(decoder, session)
  }
}

const paths = (session: Session) => session.shown.map(({ path }) => path)

describe("validation", () => {
  it("stays quiet until the first submit", () => {
    const { change, runs, start } = form(Pair)
    const session = change(change(start(), "a", "x"), "a", "y")
    assert.strictEqual(runs(), 0)
    assert.isUndefined(session.isValid)
    assert.deepStrictEqual(session.shown, [])
  })

  it("returns the same session when nothing changed", () => {
    const { change, start } = form(Pair)
    const session = start({ a: "ok" })
    assert.strictEqual(change(session, "a", "ok"), session)
  })

  it("shows every error on a failed submit, and only refreshes those afterwards", () => {
    const { change, runs, start, submit } = form(Pair)
    const failed = submit(start({ a: "", b: "" }))
    assert.isTrue(Option.isNone(failed.value))
    assert.deepStrictEqual(paths(failed.session), ["a", "b"])
    assert.isTrue(failed.session.state.submitted)
    assert.isFalse(failed.session.isValid)

    const fixedA = change(failed.session, "a", "ok")
    assert.deepStrictEqual([paths(fixedA), fixedA.isValid], [["b"], false])
    const brokeA = change(fixedA, "a", "x")
    assert.deepStrictEqual([paths(brokeA), brokeA.isValid], [["b"], false])
    const fixedB = change(brokeA, "b", "ok")
    assert.deepStrictEqual([paths(fixedB), fixedB.isValid], [[], false])

    const before = runs()
    const quiet = change(fixedB, "a", "xy")
    assert.strictEqual(runs(), before)
    assert.isUndefined(quiet.isValid)
  })

  it("clears an error whose cause is another field", () => {
    const matching = (path: ReadonlyArray<string>) =>
      Schema.Struct({ password: Text, confirmation: Text }).check(
        Schema.makeFilter(({ confirmation, password }) =>
          password === confirmation || { path, issue: "Passwords do not match" }
        )
      )
    for (const path of [["confirmation"], []]) {
      const { change, start, submit } = form(matching(path))
      const failed = submit(start({ password: "secret", confirmation: "secre" })).session
      assert.deepStrictEqual(failed.shown, [{ path: path.join("."), message: "Passwords do not match" }])
      const corrected = change(failed, "password", "secre")
      assert.deepStrictEqual([corrected.shown, corrected.isValid], [[], true])
    }
  })

  it("checks on leaving only an edited field, and shows only its error", () => {
    const { change, leave, runs, start } = form(Pair)
    const fresh = start()
    assert.strictEqual(leave(fresh, "a"), fresh)
    assert.strictEqual(runs(), 0)
    const left = leave(change(fresh, "a", "x"), "a")
    assert.deepStrictEqual([paths(left), left.isValid, left.state.submitted], [["a"], false, false])
    assert.strictEqual(leave(left, "b"), left)
  })

  it("checks a tag on leaving it, though changing it changes its whole union", () => {
    const A = Schema.Struct({ _tag: Schema.Literal("A"), a: Text })
    const B = Schema.Struct({ _tag: Schema.Literal("B"), b: Text })
    const { change, leave, start } = form(Schema.Struct({ u: Schema.Union([A, B]) }))
    const left = leave(change(start(), "u._tag", "C"), "u._tag")
    assert.deepStrictEqual(paths(left), ["u._tag"])
  })

  it("goes back to the start on reset", () => {
    const { change, start, submit } = form(Pair)
    const session = resetSession(submit(change(start({ a: "ok" }), "a", "x")).session)
    assert.deepStrictEqual(session.state.draft, start({ a: "ok" }).state.draft)
    assert.deepStrictEqual([session.shown, session.isValid, session.state.submitted], [[], undefined, false])
  })

  it("goes back to the defaults on clear, with keys never used before", () => {
    const schema = Schema.Struct({
      tags: Schema.Array(Schema.String).pipe(Schema.withConstructorDefault(Effect.succeed(["a", "b"])))
    })
    const root = describeSchema(schema)
    const keys = ({ state }: Session) => Object.values(state.rowKeys).flat()
    const started = startSession(root, { tags: ["x", "y", "z"] })
    const cleared = clearSession(root, started)
    const again = clearSession(root, cleared)
    for (const { state } of [cleared, again]) {
      assert.deepStrictEqual([state.draft, state.baseline], [{ tags: ["a", "b"] }, { tags: ["a", "b"] }])
    }
    const used = [...keys(started), ...keys(cleared), ...keys(again)]
    assert.lengthOf(used, 7)
    assert.strictEqual(new Set(used).size, 7)
  })
})

describe("server errors", () => {
  const rejected: ReadonlyArray<FieldError> = [{ path: "a", message: "taken" }]
  const visible = (session: Session) => visibleErrors(session, rejected).map(({ path }) => path)

  it("do not come back on a corrected field when the schema stops the submit", () => {
    const { change, start, submit } = form(Pair)
    const sent = submit(start({ a: "first", b: "ok" })).session
    assert.deepStrictEqual(visible(sent), ["a"])
    const stopped = submit(change(change(sent, "a", "other"), "b", "x")).session
    assert.deepStrictEqual(visible(stopped), ["b"])
  })

  it("stay while other fields change and the schema stops the submit", () => {
    const { change, start, submit } = form(Pair)
    const sent = submit(start({ a: "first", b: "ok" })).session
    assert.deepStrictEqual(visible(submit(change(sent, "b", "x")).session), ["b", "a"])
  })
})

describe("decoding", () => {
  it("decodes a draft once until its value is handed out", () => {
    const { change, runs, start, submit } = form(Pair)
    const failed = submit(submit(start({ a: "ok", b: "" })).session).session
    assert.strictEqual(runs(), 1)
    const corrected = change(failed, "b", "ok")
    assert.strictEqual(runs(), 2)
    assert.deepStrictEqual(Option.getOrThrow(submit(corrected).value), { a: "ok", b: "ok" })
    assert.strictEqual(runs(), 2)
  })

  it("hands out a value only once", () => {
    const { start, submit } = form(Schema.Struct({
      born: Schema.DateFromString,
      pin: Schema.RedactedFromValue(Schema.String)
    }))
    const initial = { born: "1815-12-10", pin: "1234" }
    const one = submit(start(initial))
    const first = Option.getOrThrow(one.value)
    const second = Option.getOrThrow(submit(start(initial)).value)
    assert.notStrictEqual(first.born, second.born)
    assert.deepStrictEqual(first.born, second.born)

    Redacted.wipeUnsafe(first.pin)
    const again = Option.getOrThrow(submit(one.session).value)
    assert.strictEqual(Redacted.value(again.pin), "1234")
  })

  it("decodes a draft that is not an object", () => {
    const { start, submit } = form(Schema.NonEmptyString)
    assert.deepStrictEqual(submit(start("ada")).value, Option.some("ada"))
    assert.isTrue(Option.isNone(submit(start("")).value))
  })
})
