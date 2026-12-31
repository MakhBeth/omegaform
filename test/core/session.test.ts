import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Redacted, Schema } from "effect"
import { items } from "../../src/form/choice.ts"
import * as Form from "../../src/form/form.ts"
import { writing as write } from "../../src/form/write.ts"
import {
  addRow,
  change,
  clear,
  init,
  leave,
  refused,
  removeRow,
  reset,
  rows,
  shown,
  type State,
  trySubmit,
  unfilled
} from "./page.ts"

const Text = Schema.String.check(Schema.isMinLength(2))
const Pair = Schema.Struct({ a: Text, b: Text })

const form = <T, E>(schema: Schema.Codec<T, E>) => ({
  /** Where an error shows. */
  paths: (state: State) => shown(schema, state),
  start: (initial?: unknown) => init(schema, initial),
  change: (state: State, path: string, value: unknown) => change(schema, state, path, value),
  leave: (state: State, path: string) => leave(schema, state, path),
  add: (state: State, path: string) => addRow(schema, state, path),
  remove: (state: State, path: string, index: number) => removeRow(schema, state, path, index),
  submit: (state: State) => {
    const { state: next, value } = trySubmit(schema, state)
    return { state: next, value: value as Option.Option<T> }
  }
})

/** A text that counts how often a form decoded it. */
const counted = (text: Schema.Codec<string>) => {
  let runs = 0
  const field = text.check(Schema.makeFilter(() => {
    runs++
    return true
  }))
  return { field, runs: () => runs }
}

const countedPair = () => {
  const { field, runs } = counted(Text)
  return { runs, ...form(Schema.Struct({ a: field, b: Text })) }
}

describe("validation", () => {
  it("stays quiet until the first submit", () => {
    const { change, paths, runs, start } = countedPair()
    const state = change(change(start(), "a", "x"), "a", "y")
    assert.strictEqual(runs(), 0)
    assert.deepStrictEqual(paths(state), [])
  })

  it("returns the same state when nothing changed", () => {
    const { change, start } = form(Pair)
    const state = start({ a: "ok" })
    assert.strictEqual(change(state, "a", "ok"), state)
  })

  it("shows every error on a failed submit, and only refreshes those afterwards", () => {
    const { change, paths, runs, start, submit } = countedPair()
    const failed = submit(start({ a: "", b: "" }))
    assert.isTrue(Option.isNone(failed.value))
    assert.deepStrictEqual(paths(failed.state), ["a", "b"])
    assert.isTrue(failed.state.submitted)

    const fixedA = change(failed.state, "a", "ok")
    assert.deepStrictEqual(paths(fixedA), ["b"])
    const brokeA = change(fixedA, "a", "x")
    assert.deepStrictEqual(paths(brokeA), ["b"])
    const fixedB = change(brokeA, "b", "ok")
    assert.deepStrictEqual(paths(fixedB), [])

    const before = runs()
    assert.deepStrictEqual(paths(change(fixedB, "a", "xy")), [])
    assert.strictEqual(runs(), before)
  })

  it("clears an error whose cause is another field", () => {
    const matching = (path: ReadonlyArray<string>) =>
      Schema.Struct({ password: Text, confirmation: Text }).check(
        Schema.makeFilter(({ confirmation, password }) =>
          password === confirmation || { path, issue: "Passwords do not match" }
        )
      )
    for (const path of [["confirmation"], []]) {
      const { change, paths, start, submit } = form(matching(path))
      const failed = submit(start({ password: "secret", confirmation: "secre" })).state
      assert.deepStrictEqual(paths(failed), [path.join(".")])
      assert.deepStrictEqual(paths(change(failed, "password", "secre")), [])
    }
  })

  it("checks on leaving only an edited field, and shows only its error", () => {
    const { change, leave, paths, runs, start } = countedPair()
    const fresh = start()
    assert.strictEqual(leave(fresh, "a"), fresh)
    assert.strictEqual(runs(), 0)
    const left = leave(change(fresh, "a", "x"), "a")
    assert.deepStrictEqual([paths(left), left.submitted], [["a"], false])
    assert.strictEqual(leave(left, "b"), left)
  })

  it("checks a tag on leaving it, though changing it changes its whole union", () => {
    const A = Schema.Struct({ _tag: Schema.Literal("A"), a: Text })
    const B = Schema.Struct({ _tag: Schema.Literal("B"), b: Text })
    const { change, leave, paths, start } = form(Schema.Struct({ u: Schema.Union([A, B]) }))
    const left = leave(change(start(), "u._tag", "C"), "u._tag")
    assert.deepStrictEqual(paths(left), ["u._tag"])
  })

  it("goes back to the start on reset", () => {
    const { change, paths, start, submit } = form(Pair)
    const state = reset(submit(change(start({ a: "ok" }), "a", "x")).state)
    assert.deepStrictEqual(state.draft, start({ a: "ok" }).draft)
    assert.deepStrictEqual([paths(state), state.submitted], [[], false])
  })

  it("goes back to the defaults on clear, with keys never used before", () => {
    const schema = Schema.Struct({
      tags: Schema.Array(Schema.String).pipe(Schema.withConstructorDefault(Effect.succeed(["a", "b"])))
    })
    const keys = (state: State) => rows(state, "tags").map(({ key }) => key)
    const started = init(schema, { tags: ["x", "y", "z"] })
    const cleared = clear(schema, started)
    const again = clear(schema, cleared)
    for (const state of [cleared, again]) {
      assert.deepStrictEqual([state.draft, state.baseline], [{ tags: ["a", "b"] }, { tags: ["a", "b"] }])
    }
    const used = [...keys(started), ...keys(cleared), ...keys(again)]
    assert.lengthOf(used, 7)
    assert.strictEqual(new Set(used).size, 7)
  })
})

describe("values nobody gave", () => {
  it("are the ones only initial gave after a clear, and after the reset that follows", () => {
    const schema = Schema.Struct({ id: Schema.String })
    for (const id of ["42", ""]) {
      const cleared = clear(schema, init(schema, { id }))
      for (const state of [cleared, reset(cleared)]) {
        assert.deepStrictEqual(unfilled(schema, state, (name) => name === "id"), ["id"])
      }
    }
  })
})

describe("rows", () => {
  const User = Schema.Struct({ name: Schema.NonEmptyString })
  const Users = Schema.Struct({ users: Schema.Array(User) })
  const named = (...names: ReadonlyArray<string>) => ({ users: names.map((name) => ({ name })) })

  it("keep their errors when another one goes", () => {
    const { paths, remove, start, submit } = form(Users)
    const failed = submit(start(named("", "b", ""))).state
    assert.deepStrictEqual(paths(failed), ["users.0.name", "users.2.name"])
    assert.deepStrictEqual(paths(remove(failed, "users", 1)), ["users.0.name", "users.1.name"])
    assert.deepStrictEqual(paths(remove(failed, "users", 0)), ["users.1.name"])
    assert.strictEqual(remove(failed, "users", 9), failed)
  })

  it("show no errors when new, until the next submit", () => {
    const { add, paths, start, submit } = form(Users)
    const added = add(submit(start(named("", "b", ""))).state, "users")
    assert.deepStrictEqual(paths(added), ["users.0.name", "users.2.name"])
    assert.deepStrictEqual(paths(submit(added).state), ["users.0.name", "users.2.name", "users.3.name"])
  })

  it("show nothing on leaving a field nobody touched, a tag included", () => {
    const Pet = Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("Cat"), name: Schema.NonEmptyString }),
      Schema.Struct({ _tag: Schema.Literal("Dog"), name: Schema.NonEmptyString })
    ])
    const { add, change, leave, paths, start } = form(Schema.Struct({ pets: Schema.Array(Pet) }))
    const added = add(start(), "pets")
    assert.strictEqual(leave(added, "pets.0._tag"), added)
    assert.strictEqual(leave(added, "pets.0.name"), added)
    const tagged = change(added, "pets.0._tag", "Cat")
    assert.strictEqual(leave(tagged, "pets.0.name"), tagged)
    const typed = change(change(tagged, "pets.0.name", "x"), "pets.0.name", "")
    assert.deepStrictEqual(paths(leave(typed, "pets.0.name")), ["pets.0.name"])
  })

  it("show nothing on leaving a field that started again with its branch", () => {
    const { change, leave, paths, start } = form(Schema.Struct({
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
    assert.deepStrictEqual(typed.edited, ["place", "place.lat"])
    const back = change(change(typed, "place", undefined), "place", {})
    assert.deepStrictEqual(back.edited, ["place"])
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
    const { change, leave, paths, remove, start } = form(Users)
    const typed = change(start(named("a", "b")), "users.1.name", "")
    assert.deepStrictEqual(paths(leave(remove(typed, "users", 0), "users.0.name")), ["users.0.name"])
  })

  it("come and go without decoding while no error is on show", () => {
    const { field, runs } = counted(Schema.NonEmptyString)
    const { add, paths, remove, start } = form(Schema.Struct({ users: Schema.Array(Schema.Struct({ name: field })) }))
    assert.deepStrictEqual(paths(remove(add(start(named("a")), "users"), "users", 0)), [])
    assert.strictEqual(runs(), 0)
  })

  const AtLeastTwo = Schema.Struct({ users: Schema.Array(User).check(Schema.isMinLength(2)) })

  it("lose the error on their list as soon as there are enough", () => {
    const { add, change, paths, start, submit } = form(AtLeastTwo)
    const failed = submit(start(named("a"))).state
    assert.deepStrictEqual(paths(failed), ["users"])
    const added = add(failed, "users")
    assert.deepStrictEqual(paths(added), [])
    assert.deepStrictEqual(paths(change(added, "users.1.name", "b")), [])
  })

  it("show nothing below the minimum until the submit", () => {
    const { paths, remove, start, submit } = form(AtLeastTwo)
    const removed = remove(start(named("a", "b")), "users", 0)
    assert.deepStrictEqual(paths(removed), [])
    assert.deepStrictEqual(paths(submit(removed).state), ["users"])
  })
})

describe("server errors", () => {
  const visible = (state: State) => refused(Pair, state, ["a"])

  it("do not come back on a corrected field when the schema stops the submit", () => {
    const { change, start, submit } = form(Pair)
    const sent = submit(start({ a: "first", b: "ok" })).state
    assert.deepStrictEqual(visible(sent), ["a"])
    const stopped = submit(change(change(sent, "a", "other"), "b", "x")).state
    assert.deepStrictEqual(visible(stopped), ["b"])
  })

  it("stay while other fields change and the schema stops the submit", () => {
    const { change, start, submit } = form(Pair)
    const sent = submit(start({ a: "first", b: "ok" })).state
    assert.deepStrictEqual(visible(submit(change(sent, "b", "x")).state), ["b", "a"])
  })
})

describe("decoding", () => {
  it("decodes a draft once until its value is handed out", () => {
    const { change, runs, start, submit } = countedPair()
    const failed = submit(submit(start({ a: "ok", b: "" })).state).state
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
    const again = Option.getOrThrow(submit(one.state).value)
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
    const { change, paths, start, submit } = form(All)
    const failed = submit(start({
      address: { name: "Ada", city: "" },
      people: [{ name: "Ada", city: "" }],
      tags: ["ok", ""]
    })).state
    assert.deepStrictEqual(paths(failed), ["address.city", "people.0.city", "tags.1"])
    assert.notInclude(paths(change(failed, "address", { city: "Roma" })), "address.name")
    const people = [{ name: "Ada", city: "" }, { name: "Eva", city: "" }]
    assert.deepStrictEqual(paths(change(failed, "people", people)), ["address.city", "people.0.city", "tags.1"])
    assert.deepStrictEqual(paths(change(failed, "tags", ["", ""])), ["address.city", "people.0.city", "tags.1"])
  })

  it("shows the errors of a list in one control wherever they moved", () => {
    const { form: bare } = Form.make("Example", Schema.Struct({ tags: Schema.Array(Text) }))
    const one = { path: "tags", id: "tags", kit: {} }
    const made = items(bare, one, { parts: [one], props: {} })
    const begun = made.begin({ initial: { tags: ["ok", ""] } }, made)
    const failed = made.submit(begun, undefined, made).model
    const { step, value } = write("tags", ["", "ok"])
    const moved = step(failed, value as never, made).model
    assert.deepStrictEqual([failed, moved].map((model) => made.found(model, made).map(({ path }) => path)), [["tags"], ["tags"]])
  })

  it("leaves the error of a row that has its own select on that row", () => {
    const { form: bare } = Form.make("Example", Schema.Struct({ tags: Schema.Array(Schema.Literals(["a", "b"])) }))
    const one = { path: "tags.0", id: "tags.0", kit: {} }
    const made = items(bare, one, { parts: [one], props: {} })
    const failed = made.submit(made.begin({ initial: { tags: ["x"] } }, made), undefined, made).model
    assert.deepStrictEqual(made.found(failed, made).map(({ path }) => path), ["tags.0"])
  })
})
