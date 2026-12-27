import { assert, describe, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { withoutUnfilled } from "../../src/core/unfilled.ts"
import { validatorFor } from "../../src/core/validate.ts"

const Person = Schema.Struct({ name: Schema.NonEmptyString, news: Schema.Boolean })
const People = Schema.Struct({
  people: Schema.Array(Person).check(
    Schema.makeFilter((people) => new Set(people.map(({ name }) => name)).size === people.length || "a name twice")
  )
})
const validate = withoutUnfilled(validatorFor(People), "leaveOut")
const blank = { name: undefined, news: false }
const ada = { name: "Ada", news: true }

describe("rows nobody filled in", () => {
  it("are left out of the value", () => {
    assert.deepStrictEqual(validate({ people: [blank, ada, blank] }), Result.succeed({ people: [ada] }))
  })

  it("don't change the number of the row an error is about", () => {
    const result = validate({ people: [blank, ada, blank, { name: undefined, news: true }] })
    assert.deepStrictEqual(Result.isFailure(result) && result.failure.map(({ path }) => path), ["people.3.name"])
  })

  it("don't hide what is wrong with the whole list", () => {
    assert.deepStrictEqual(
      validate({ people: [ada, blank, ada] }),
      Result.fail([{ path: "people", message: "a name twice" }])
    )
  })

  it("are also the ones a rule names", () => {
    const Guests = Schema.Struct({
      people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, kind: Schema.Literals(["guest", "member"]) }))
    })
    const left = { name: undefined, kind: "guest" }
    const member = { name: "Ada", kind: "member" } as const
    const byRule = withoutUnfilled(validatorFor(Guests), ({ name }) => name === undefined)
    assert.deepStrictEqual(byRule({ people: [left, member] }), Result.succeed({ people: [member] }))
    const byNothing = withoutUnfilled(validatorFor(Guests), "leaveOut")
    assert.isTrue(Result.isFailure(byNothing({ people: [left, member] })))
  })
})
