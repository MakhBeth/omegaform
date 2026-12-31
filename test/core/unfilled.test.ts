import { assert, describe, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { issuesFor } from "../../src/core/form/all.ts"
import { keepOnly, onPage, withoutBlank } from "../../src/core/form/blank.ts"
import { fresh, start } from "../../src/core/form/draft.ts"
import { begin, type Model } from "../../src/core/form/model.ts"
import { kindAt } from "../../src/core/form/read.ts"
import { keysOf } from "../../src/core/form/rows.ts"
import { child, get, set } from "../../src/core/path.ts"
import { formatIssue } from "./core.ts"

interface Left {
  readonly saved: unknown
  readonly page: unknown
  /** The keys of the rows in each list. */
  readonly keys: Readonly<Record<string, ReadonlyArray<string | number>>>
  /** The lists that are empty on purpose. */
  readonly blanks: ReadonlyArray<string>
}

interface Subject {
  /** What is saved, and what stays on the page. `added` gets a row first. */
  readonly leaveOut: (
    schema: Schema.Codec<unknown, unknown>,
    initial: unknown,
    lists?: "all" | ReadonlyArray<string>,
    added?: string
  ) => Left
}

/** The keys of every list, by its path with the keys of the rows around it. */
const keysIn = (model: Model, now = "", path = ""): ReadonlyArray<readonly [string, ReadonlyArray<number>]> => {
  const held = get(model.draft, now)
  if (typeof held !== "object" || held === null) return []
  if (!Array.isArray(held)) {
    return Object.keys(held).flatMap((name) => keysIn(model, child(now, name), child(path, name)))
  }
  const { keys } = keysOf(model, now)
  return [[path, keys], ...keys.flatMap((key, index) => keysIn(model, child(now, `${index}`), child(path, `#${key}`)))]
}

const { leaveOut }: Subject = {
  leaveOut: (schema, initial, lists = "all", added) => {
    const { ast } = schema
    const draft = start(ast, initial)
    const row = added === undefined ? undefined : kindAt(ast, added, draft)?.list?.rest[0]
    const model = begin(row === undefined || added === undefined ? draft : set(draft, child(added, "0"), fresh(row)))
    const filled = withoutBlank(ast, model.draft, lists)
    const result = issuesFor(schema)(filled.draft)
    const left = keepOnly(model, filled)
    const pathOf = (path: string) => onPage(filled, { path, issues: [] }).path
    return {
      saved: Result.isSuccess(result)
        ? result.success
        : result.failure.map((issue) => formatIssue({ ...issue, path: pathOf(issue.path) })),
      page: left.draft,
      keys: Object.fromEntries(keysIn(left)),
      blanks: Object.keys(left.at["given"] ?? {})
    }
  }
}

const Named = Schema.Struct({ name: Schema.NonEmptyString })
const Person = Schema.Struct({ name: Schema.NonEmptyString, news: Schema.Boolean })
const People = Schema.Struct({
  people: Schema.Array(Person).check(
    Schema.makeFilter((people) => new Set(people.map(({ name }) => name)).size === people.length || "a name twice")
  )
})
const ada = { name: "Ada", news: true }

describe("rows nobody filled in", () => {
  it("are left out of the value and of the page", () => {
    const { page, saved } = leaveOut(People, { people: [{}, ada, {}] })
    assert.deepStrictEqual(saved, { people: [ada] })
    assert.deepStrictEqual(page, { people: [ada] })
  })

  it("don't change the number of the row an error is about", () => {
    const { saved } = leaveOut(People, { people: [{}, ada, {}, { news: true }] })
    assert.deepStrictEqual(saved, [{ path: "people.3.name", message: "Enter a value" }])
  })

  it("don't hide what is wrong with the whole list", () => {
    const { saved } = leaveOut(People, { people: [ada, {}, ada] })
    assert.deepStrictEqual(saved, [{ path: "people", message: "a name twice" }])
  })

  it("can hold other rows nobody filled in", () => {
    const TeamOf = Schema.Struct({ title: Schema.String, people: Schema.Array(Named) })
    const Teams = Schema.Struct({ teams: Schema.Array(TeamOf) })
    const { keys, page, saved } = leaveOut(Teams, {
      teams: [{ people: [{}] }, { title: "A", people: [{}, { name: "Ada" }] }, { title: "B", people: [{}] }]
    })
    const teams = [{ title: "A", people: [{ name: "Ada" }] }, { title: "B", people: [] }]
    assert.deepStrictEqual(saved, { teams })
    assert.deepStrictEqual(page, { teams })
    const [first, second] = keys["teams"] ?? []
    assert.lengthOf(keys["teams"] ?? [], 2)
    assert.lengthOf(keys[`teams.#${first}.people`] ?? [], 1)
    assert.lengthOf(keys[`teams.#${second}.people`] ?? [], 0)
  })

  it("aren't the ones where people chose No, or an empty option", () => {
    const Answers = Schema.Struct({
      answers: Schema.Array(Schema.Struct({ answer: Schema.NullOr(Schema.Literals([true, false, ""])) }))
    })
    const { saved } = leaveOut(Answers, { answers: [{ answer: false }, { answer: null }, { answer: "" }] })
    assert.deepStrictEqual(saved, { answers: [{ answer: false }, { answer: "" }] })
  })

  it("aren't the ones with the No of a boolean that starts without a value", () => {
    const Asked = Schema.Struct({ people: Schema.Array(Schema.Struct({ coming: Schema.NullOr(Schema.Boolean) })) })
    const { saved } = leaveOut(Asked, { people: [{ coming: false }, {}] })
    assert.deepStrictEqual(saved, { people: [{ coming: false }] })
  })

  it("aren't the ones that lack nothing and say no", () => {
    const Answer = Schema.Struct({ coming: Schema.Boolean, notes: Schema.Array(Named) })
    const Answers = Schema.Struct({ answers: Schema.Array(Answer) })
    const { page, saved } = leaveOut(Answers, { answers: [{ coming: false }, { coming: true }, { notes: [{}] }] })
    const no = { coming: false, notes: [] }
    assert.deepStrictEqual(saved, { answers: [no, { coming: true, notes: [] }, no] })
    assert.deepStrictEqual(page, saved)
  })

  it("can hold what the schema gives a new row, until people change it", () => {
    const Kind = Schema.Literals(["guest", "member"]).pipe(Schema.withConstructorDefault(Effect.succeed("guest")))
    const Guest = Schema.Struct({ name: Schema.NonEmptyString, kind: Kind, phones: Schema.Array(Named) })
    const Guests = Schema.Struct({ people: Schema.Array(Guest) })
    assert.deepStrictEqual(leaveOut(Guests, { people: [{}, { phones: [{}] }] }).saved, { people: [] })
    assert.deepStrictEqual(leaveOut(Guests, { people: [{ kind: "member" }] }).saved, [
      { path: "people.0.name", message: "Enter a value" }
    ])
  })

  it("aren't the ones that lack nothing with what the schema gives them", () => {
    const Days = Schema.Finite.pipe(Schema.withConstructorDefault(Effect.succeed(365)))
    const Terms = Schema.Struct({ terms: Schema.Array(Schema.Struct({ days: Days, note: Schema.String })) })
    assert.deepStrictEqual(leaveOut(Terms, { terms: [{}] }).saved, { terms: [{ days: 365, note: "" }] })
  })

  it("leave a list that can be missing empty, also in a row that says no", () => {
    const Answer = Schema.Struct({ coming: Schema.Boolean, notes: Schema.NullOr(Schema.Array(Named)) })
    const { page, saved } = leaveOut(Schema.Struct({ answers: Schema.Array(Answer) }), { answers: [{ notes: [{}] }] })
    assert.deepStrictEqual(saved, { answers: [{ coming: false, notes: null }] })
    assert.deepStrictEqual(page, saved)
  })

  it("aren't the ones with a value the schema doesn't give", () => {
    const Guests = Schema.Struct({
      people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, kind: Schema.Literals(["guest", "member"]) }))
    })
    const { saved } = leaveOut(Guests, { people: [{ kind: "guest" }] })
    assert.deepStrictEqual(saved, [{ path: "people.0.name", message: "Enter a value" }])
  })

  it("can be the first of a list that needs one, but not a position of a tuple", () => {
    const List = Schema.Struct({ people: Schema.NonEmptyArray(Named) })
    assert.deepStrictEqual(leaveOut(List, { people: [{}, { name: "Ada" }] }).saved, { people: [{ name: "Ada" }] })
    const Note = Schema.Struct({ text: Schema.String })
    const Pair = Schema.Struct({ pair: Schema.Tuple([Note, Note]) })
    const pair = [{ text: "" }, { text: "b" }]
    const { page, saved } = leaveOut(Pair, { pair })
    assert.deepStrictEqual(saved, { pair })
    assert.deepStrictEqual(page, { pair })
  })

  it("stay in the lists the form doesn't name", () => {
    const Member = Schema.Struct({ name: Schema.NonEmptyString, phones: Schema.Array(Named) })
    const Team = Schema.Struct({ people: Schema.Array(Member) })
    const initial = { people: [{ name: "Ada", phones: [{ name: "home" }, {}] }, { phones: [{}] }] }
    const all = { people: [{ name: "Ada", phones: [{ name: "home" }] }] }
    const errors = (...paths: ReadonlyArray<string>) => paths.map((path) => ({ path, message: "Enter a value" }))
    assert.deepStrictEqual(leaveOut(Team, initial).saved, all)
    assert.deepStrictEqual(leaveOut(Team, initial, ["people", "people.phones"]).saved, all)
    assert.deepStrictEqual(leaveOut(Team, initial, ["people"]).saved, errors("people.0.phones.1.name"))
    assert.deepStrictEqual(leaveOut(Team, initial, ["people.phones"]).saved, errors("people.1.name"))
  })

  it("don't keep the row around them", () => {
    const Child = Schema.Struct({ name: Schema.NonEmptyString, news: Schema.Boolean })
    const Parents = Schema.Struct({ parents: Schema.Array(Schema.Struct({ children: Schema.Array(Child) })) })
    for (const lists of ["all", ["parents"]] as const) {
      assert.deepStrictEqual(leaveOut(Parents, { parents: [{ children: [{}] }] }, lists).saved, { parents: [] })
    }
  })

  it("aren't the ones where people changed a default, also to no", () => {
    const News = Schema.Boolean.pipe(Schema.withConstructorDefault(Effect.succeed(true)))
    const Member = Schema.Struct({ name: Schema.NonEmptyString, news: News })
    const Members = Schema.Struct({ people: Schema.Array(Member) })
    assert.deepStrictEqual(leaveOut(Members, { people: [{}] }).saved, { people: [] })
    assert.deepStrictEqual(leaveOut(Members, { people: [{ news: false }] }).saved, [
      { path: "people.0.name", message: "Enter a value" }
    ])
  })

  it("are compared with the default of the whole row, and with the one it has now", () => {
    const Reasoned = Schema.Struct({ reason: Schema.String, news: Schema.Boolean }).check(
      Schema.makeFilter(({ news, reason }) => news || reason !== "" || "say why")
    )
    const Row = Reasoned.pipe(Schema.withConstructorDefault(Effect.succeed({ reason: "", news: true })))
    const Members = Schema.Struct({ people: Schema.Array(Row) })
    assert.deepStrictEqual(leaveOut(Members, { people: [{ news: false }] }).saved, [
      { path: "people.0", message: "say why" }
    ])
    const kinds = ["guest", "member"]
    const Kind = Schema.String.pipe(Schema.withConstructorDefault(Effect.sync(() => kinds[0]!)))
    const Guests = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, kind: Kind })) })
    assert.deepStrictEqual(leaveOut(Guests, { people: [{}] }).saved, { people: [] })
    kinds.reverse()
    assert.deepStrictEqual(leaveOut(Guests, { people: [{ kind: "guest" }] }).saved, [
      { path: "people.0.name", message: "Enter a value" }
    ])
  })

  it("empty a form that is itself a list", () => {
    assert.strictEqual(leaveOut(Schema.NullOr(Schema.NonEmptyArray(Named)), [{}]).saved, null)
  })

  it("can hold a section people added and left as it was", () => {
    const Kind = Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("home")))
    const Address = Schema.Struct({ kind: Kind, city: Schema.NonEmptyString })
    const Member = Schema.Struct({ name: Schema.NonEmptyString, address: Schema.optionalKey(Address) })
    const { saved } = leaveOut(Schema.Struct({ people: Schema.Array(Member) }), { people: [{ address: {} }] })
    assert.deepStrictEqual(saved, { people: [] })
  })

  it("are looked at once, however deep they are", () => {
    interface Tree {
      readonly news: boolean
      readonly children: ReadonlyArray<Tree>
    }
    const calls: Array<boolean> = []
    const News = Schema.Boolean.check(Schema.makeFilter((news) => calls.push(news) > 0))
    const Tree: Schema.Codec<Tree> = Schema.Struct({
      news: News,
      children: Schema.Array(Schema.suspend((): Schema.Codec<Tree> => Tree))
    })
    const deep = Array.from({ length: 15 }).reduce((children: ReadonlyArray<unknown>) => [{ children }], [])
    leaveOut(Schema.Struct({ children: Schema.Array(Tree) }), { children: deep })
    assert.isBelow(calls.length, 500)
  })

  it("aren't the valid ones with an address or a file by default", () => {
    const home = new URL("https://example.com/")
    const Link = Schema.Struct({ at: Schema.URL.pipe(Schema.withConstructorDefault(Effect.succeed(home))) })
    assert.deepStrictEqual(leaveOut(Schema.Struct({ links: Schema.Array(Link) }), { links: [{}] }).saved, {
      links: [{ at: home }]
    })
  })

  it("leave nothing of theirs behind", () => {
    const Member = Schema.Struct({ name: Schema.NonEmptyString, phones: Schema.Array(Named) })
    const Team = Schema.Struct({ people: Schema.Array(Member) })
    const { blanks, keys } = leaveOut(Team, { people: [{ name: "", phones: [{ name: "" }] }] })
    assert.deepStrictEqual(keys, { people: [] })
    assert.deepStrictEqual(blanks, ["people"])
  })

  it("mark a list as empty only once", () => {
    const Team = Schema.Struct({ people: Schema.Array(Named) })
    assert.deepStrictEqual(leaveOut(Team, { people: [] }, "all", "people").blanks, ["people"])
  })
})
