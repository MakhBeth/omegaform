import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Redacted, Schema } from "effect"
import { describe as describeSchema } from "../../src/core/meta.ts"
import {
  addRowTo,
  changeField,
  clearSession,
  leaveField,
  decoderFor,
  removeRowFrom,
  resetSession,
  type Session,
  startSession,
  trySubmit,
  visibleErrors
} from "../../src/core/session.ts"
import { unfilled } from "../../src/core/state.ts"
import type { FieldError } from "../../src/core/check.ts"
import { validatorFor } from "../../src/core/messages.ts"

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
    change: (session: Session, path: string, value: unknown, isControl = true) =>
      changeField(root, decoder, session, path, value, isControl),
    leave: (session: Session, path: string) => leaveField(decoder, session, path),
    add: (session: Session, path: string) => addRowTo(root, decoder, session, path),
    remove: (session: Session, path: string, index: number) => removeRowFrom(root, decoder, session, path, index),
    submit: (session: Session, stopped?: boolean) => trySubmit(decoder, session, stopped)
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

describe("a stopped submit", () => {
  it("hands nothing out of a valid draft, and doesn't decode it again when it goes", () => {
    const { change, runs, start, submit } = form(Pair)
    const typed = change(start({ a: "ok", b: "" }), "b", "ok")
    const { session, value } = submit(typed, true)
    assert.isTrue(Option.isNone(value))
    assert.deepStrictEqual([session.shown, session.isValid], [[], false])
    assert.deepStrictEqual([session.state.submitted, session.state.edited], [true, ["b"]])
    assert.deepStrictEqual(submit(session).value, Option.some({ a: "ok", b: "ok" }))
    assert.strictEqual(runs(), 1)
  })

  it("shows the errors of an invalid draft as any other", () => {
    const { change, start, submit } = form(Pair)
    const typed = change(start({ a: "ok" }), "b", "x")
    assert.deepStrictEqual(paths(submit(typed, true).session), ["b"])
    assert.deepStrictEqual(submit(typed, true), submit(typed))
  })
})

describe("values nobody gave", () => {
  it("are the ones only initial gave after a clear, and after the reset that follows", () => {
    const root = describeSchema(Schema.Struct({ id: Schema.String }))
    for (const id of ["42", ""]) {
      const cleared = clearSession(root, startSession(root, { id }))
      for (const { state } of [cleared, resetSession(cleared)]) {
        assert.deepStrictEqual(unfilled(root, state, (name) => name === "id"), ["id"])
      }
    }
  })
})

describe("rows", () => {
  const User = Schema.Struct({ name: Schema.NonEmptyString })
  const Users = Schema.Struct({ users: Schema.Array(User) })
  const named = (...names: ReadonlyArray<string>) => ({ users: names.map((name) => ({ name })) })

  it("keep their errors when another one goes", () => {
    const { remove, start, submit } = form(Users)
    const failed = submit(start(named("", "b", ""))).session
    assert.deepStrictEqual(paths(failed), ["users.0.name", "users.2.name"])
    assert.deepStrictEqual(paths(remove(failed, "users", 1)), ["users.0.name", "users.1.name"])
    assert.deepStrictEqual(paths(remove(failed, "users", 0)), ["users.1.name"])
    assert.strictEqual(remove(failed, "users", 9), failed)
  })

  it("show no errors when new, until the next submit", () => {
    const { add, start, submit } = form(Users)
    const added = add(submit(start(named("", "b", ""))).session, "users")
    assert.deepStrictEqual(paths(added), ["users.0.name", "users.2.name"])
    assert.deepStrictEqual(paths(submit(added).session), ["users.0.name", "users.2.name", "users.3.name"])
  })

  it("show nothing on leaving a field nobody touched, a tag included", () => {
    const Pet = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("Cat"), name: Schema.NonEmptyString }),
      Schema.Struct({ _tag: Schema.Literal("Dog"), name: Schema.NonEmptyString })
    ])
    const { add, change, leave, start } = form(Schema.Struct({ pets: Schema.Array(Pet) }))
    const added = add(start(), "pets")
    assert.strictEqual(leave(added, "pets.0._tag"), added)
    assert.strictEqual(leave(added, "pets.0.name"), added)
    const tagged = change(added, "pets.0._tag", "Cat")
    assert.strictEqual(leave(tagged, "pets.0.name"), tagged)
    const typed = change(change(tagged, "pets.0.name", "x"), "pets.0.name", "")
    assert.deepStrictEqual(paths(leave(typed, "pets.0.name")), ["pets.0.name"])
  })

  it("show nothing on leaving a field that started again with its branch", () => {
    const { change, leave, start } = form(Schema.Struct({
      pet: Schema.Union([
        Schema.TaggedStruct("Cat", { x: Schema.String, name: Schema.NonEmptyString }),
        Schema.TaggedStruct("Dog", { x: Schema.Literals(["S", "M"]), name: Schema.NonEmptyString })
      ])
    }))
    const typed = change(change(change(start(), "pet.x", "a"), "pet.name", "b"), "pet.name", "")
    const dog = change(typed, "pet._tag", "Dog")
    assert.strictEqual(leave(dog, "pet.x"), dog)
    assert.deepStrictEqual(paths(leave(dog, "pet.name")), ["pet.name"])
  })

  it("show nothing on leaving a field that started again with its struct", () => {
    const Place = Schema.Struct({ lat: Schema.Finite, name: Schema.NonEmptyString })
    const { change, leave, start } = form(Schema.Struct({ place: Schema.NullOr(Place) }))
    const typed = change(change(change(start(), "place", {}), "place.lat", 5), "place.lat", "")
    assert.deepStrictEqual(typed.state.edited, ["place", "place.lat"])
    const back = change(change(typed, "place", undefined), "place", {})
    assert.deepStrictEqual(back.state.edited, ["place"])
    assert.strictEqual(leave(back, "place.lat"), back)
  })

  it("show nothing on leaving a new row's field after the whole form changed branch", () => {
    const Root = Schema.Union([
      Schema.TaggedStruct("Solo", { name: Schema.NonEmptyString }),
      Schema.TaggedStruct("Team", { users: Schema.Array(User) })
    ])
    const { add, change, leave, start } = form(Root)
    const added = add(change(start(), "_tag", "Team"), "users")
    assert.strictEqual(leave(added, "users.0.name"), added)
  })

  it("take what people changed with them", () => {
    const { change, leave, remove, start } = form(Users)
    const typed = change(start(named("a", "b")), "users.1.name", "")
    assert.deepStrictEqual(paths(leave(remove(typed, "users", 0), "users.0.name")), ["users.0.name"])
  })

  it("come and go without decoding while no error is on show", () => {
    const { add, remove, runs, start } = form(Users)
    const session = remove(add(start(named("a")), "users"), "users", 0)
    assert.strictEqual(runs(), 0)
    assert.isUndefined(session.isValid)
  })

  const AtLeastTwo = Schema.Struct({ users: Schema.Array(User).check(Schema.isMinLength(2)) })

  it("lose the error on their list as soon as there are enough", () => {
    const { add, change, start, submit } = form(AtLeastTwo)
    const failed = submit(start(named("a"))).session
    assert.deepStrictEqual(paths(failed), ["users"])
    const added = add(failed, "users")
    assert.deepStrictEqual(paths(added), [])
    assert.deepStrictEqual(paths(change(added, "users.1.name", "b")), [])
  })

  it("show nothing below the minimum until the submit", () => {
    const { remove, start, submit } = form(AtLeastTwo)
    const removed = remove(start(named("a", "b")), "users", 0)
    assert.deepStrictEqual(paths(removed), [])
    assert.deepStrictEqual(paths(submit(removed).session), ["users"])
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

describe("a value written whole", () => {
  const Address = Schema.Struct({ name: Text, city: Text })
  const All = Schema.Struct({ address: Address, people: Schema.Array(Address), tags: Schema.Array(Text) })

  it("shows no error that wasn't there", () => {
    const { change, start, submit } = form(All)
    const failed = submit(start({
      address: { name: "Ada", city: "" },
      people: [{ name: "Ada", city: "" }],
      tags: ["ok", ""]
    })).session
    assert.deepStrictEqual(paths(failed), ["address.city", "people.0.city", "tags.1"])
    assert.notInclude(paths(change(failed, "address", { city: "Roma" }, false)), "address.name")
    const people = [{ name: "Ada", city: "" }, { name: "Eva", city: "" }]
    assert.deepStrictEqual(paths(change(failed, "people", people, false)), ["address.city", "people.0.city", "tags.1"])
    assert.deepStrictEqual(paths(change(failed, "tags", ["", ""], false)), ["address.city", "people.0.city", "tags.1"])
  })

  it("shows the errors of a list in one control wherever they moved", () => {
    const { change, start, submit } = form(Schema.Struct({ tags: Schema.Array(Text) }))
    const failed = submit(start({ tags: ["ok", ""] })).session
    assert.deepStrictEqual(paths(change(failed, "tags", ["", "ok"])), ["tags.0"])
  })
})
