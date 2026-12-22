import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { describe as describeSchema, type NumberMeta } from "../../src/core/meta.ts"
import { formatNumber, limitsOf, parseNumber, stepNumber, takesNegatives } from "../../src/core/number.ts"

const metaOf = (schema: Schema.Top): NumberMeta => {
  const node = describeSchema(schema)
  return node.type === "number" ? node : assert.fail("expected a number")
}

const unlimited = { min: undefined, max: undefined, step: 1, largeStep: 10 }

describe("parseNumber", () => {
  it("reads one separator as the decimal one", () => {
    const cases: ReadonlyArray<readonly [string, number]> = [
      ["1.5", 1.5],
      ["1,5", 1.5],
      ["1,50", 1.5],
      [" 12 ", 12],
      [",5", 0.5],
      ["-3", -3],
      ["1,234", 1.234],
      ["007", 7]
    ]
    for (const [text, value] of cases) assert.strictEqual(parseNumber(text), value, text)
  })

  it("refuses what isn't a number yet, or never will be", () => {
    for (const text of ["", "-", "1,", "1.234,5", "1e5", "Infinity", "12a", "9".repeat(400)]) {
      assert.isUndefined(parseNumber(text), text)
    }
  })
})

describe("formatNumber", () => {
  it("writes every digit with the separator, without exponents or grouping", () => {
    assert.strictEqual(formatNumber(1.5, ","), "1,5")
    assert.strictEqual(formatNumber(1234567.891, "."), "1234567.891")
    assert.strictEqual(formatNumber(1e21, "."), "1000000000000000000000")
    assert.strictEqual(formatNumber(1e-7, "."), "0.0000001")
  })
})

describe("limitsOf", () => {
  it("steps by 1 and 10 without limits", () => {
    assert.deepStrictEqual(limitsOf(undefined, {}), unlimited)
  })

  it("makes the large step ten steps, unless given", () => {
    assert.strictEqual(limitsOf(undefined, { step: 0.5 }).largeStep, 5)
    assert.strictEqual(limitsOf(undefined, { step: 0.07 }).largeStep, 0.7)
    assert.strictEqual(limitsOf(undefined, { step: 2, largeStep: 3 }).largeStep, 3)
  })

  it("takes the limits of the schema", () => {
    const meta = metaOf(Schema.Finite.check(Schema.isBetween({ minimum: 1, maximum: 9 })))
    assert.deepStrictEqual(limitsOf(meta, {}), { ...unlimited, min: 1, max: 9 })
  })

  it("moves an exclusive limit to the nearest value inside", () => {
    const between = { minimum: 0, maximum: 10, exclusiveMinimum: true, exclusiveMaximum: true }
    const integer = metaOf(Schema.Int.check(Schema.isBetween(between)))
    assert.deepStrictEqual(limitsOf(integer, {}), { ...unlimited, min: 1, max: 9 })
    const above = metaOf(Schema.Finite.check(Schema.isGreaterThan(0)))
    assert.strictEqual(limitsOf(above, { step: 0.1 }).min, 0.1)
    const noisy = metaOf(Schema.Finite.check(Schema.isGreaterThan(0.2)))
    assert.strictEqual(limitsOf(noisy, { step: 0.1 }).min, 0.3)
  })

  it("moves the exclusive maximum of a decimal one step down", () => {
    const below = metaOf(Schema.Finite.check(Schema.isLessThan(1)))
    assert.strictEqual(limitsOf(below, { step: 0.1 }).max, 0.9)
  })

  it("keeps the schema's own bounds when the moved ones leave the minimum above the maximum", () => {
    const between = { minimum: 0, maximum: 1, exclusiveMinimum: true, exclusiveMaximum: true }
    const narrow = limitsOf(metaOf(Schema.Finite.check(Schema.isBetween(between))), {})
    assert.deepStrictEqual(narrow, { ...unlimited, min: 0, max: 1 })
    assert.strictEqual(stepNumber(undefined, 1, narrow), 1)
  })

  it("keeps the options when an exclusive limit crosses them", () => {
    const below = metaOf(Schema.Finite.check(Schema.isLessThan(1)))
    assert.deepStrictEqual(limitsOf(below, { min: 0.5 }), { ...unlimited, min: 0.5, max: 1 })
  })

  it("keeps the strongest of an inclusive and an exclusive limit", () => {
    const meta = metaOf(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isGreaterThan(5)))
    assert.strictEqual(limitsOf(meta, {}).min, 6)
  })

  it("lets the options replace the limits of the schema", () => {
    const meta = metaOf(Schema.Finite.check(Schema.isBetween({ minimum: 1, maximum: 9 })))
    assert.deepStrictEqual(limitsOf(meta, { min: 3, max: 20 }), { ...unlimited, min: 3, max: 20 })
  })
})

describe("takesNegatives", () => {
  it("follows the lower bound of the schema, before any step", () => {
    const cases: ReadonlyArray<readonly [string, Schema.Top, boolean]> = [
      ["minimum 0", Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)), false],
      ["minimum -5", Schema.Finite.check(Schema.isGreaterThanOrEqualTo(-5)), true],
      ["above 0", Schema.Finite.check(Schema.isGreaterThan(0)), false],
      ["above -1", Schema.Finite.check(Schema.isGreaterThan(-1)), true],
      ["an integer above -1", Schema.Int.check(Schema.isGreaterThan(-1)), false]
    ]
    assert.isTrue(takesNegatives(undefined, undefined))
    for (const [title, schema, expected] of cases) {
      assert.strictEqual(takesNegatives(metaOf(schema), undefined), expected, title)
    }
  })

  it("lets the option replace the bound of the schema", () => {
    const at = (minimum: number) => metaOf(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(minimum)))
    assert.isFalse(takesNegatives(at(-5), 0))
    assert.isTrue(takesNegatives(at(0), -5))
  })
})

describe("stepNumber", () => {
  const limits = (options: { readonly min?: number; readonly max?: number } = {}) => limitsOf(undefined, options)

  it("adds without float noise", () => {
    assert.strictEqual(stepNumber(0.1, 0.2, limits()), 0.3)
  })

  it("steps an empty field from 0, then into the limits", () => {
    assert.strictEqual(stepNumber(undefined, 1, limits()), 1)
    assert.strictEqual(stepNumber(undefined, 1, limits({ min: 18 })), 18)
  })

  it("never goes against its direction", () => {
    assert.strictEqual(stepNumber(9, 10, limits({ max: 10 })), 10)
    assert.strictEqual(stepNumber(50, 1, limits({ max: 10 })), 50)
    assert.strictEqual(stepNumber(50, -1, limits({ max: 10 })), 10)
    assert.strictEqual(stepNumber(0.5, -1, limits({ min: 1 })), 0.5)
  })
})
