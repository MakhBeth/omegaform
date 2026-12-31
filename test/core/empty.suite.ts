import { assert, describe, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import type { issuesFor } from "../../src/core/check.ts"
import type { clear, write } from "../../src/core/draft.ts"
import { change, init, removeRow, rows } from "../../src/core/state.ts"

interface Core {
  readonly clear: typeof clear
  readonly issuesFor: typeof issuesFor
  readonly write: typeof write
}

/** What an emptied field holds, for any core. */
export const tests = ({ clear, issuesFor, write }: Core) => {
  type AnySchema = Schema.Codec<unknown, unknown>

  const Size = Schema.Enum({ Unknown: "", Small: "small" })
  const Optional = Schema.optionalKey(Size)
  const Nullable = Schema.NullOr(Schema.String)

  /** Two branches that say an empty `note` in different ways, told apart by `kind`. */
  const Parcel = Schema.Union([
    Schema.Struct({ kind: Schema.Literal("letter"), sender: Schema.NonEmptyString, note: Nullable }),
    Schema.Struct({ kind: Schema.Literal("box"), sender: Schema.NonEmptyString, note: Optional })
  ])
  const letter = { kind: "letter", sender: "Ada", note: "small" }
  const box = { kind: "box", sender: "Ada", note: "small" }

  const isTaken = (schema: AnySchema, draft: unknown) => Result.isSuccess(issuesFor(schema)(draft))

  describe("an emptied field, where branches without a _tag say it in different ways", () => {
    it.each([
      ["the branch that takes null", letter, { kind: "letter", sender: "Ada", note: null }],
      ["the branch that takes no key", box, { kind: "box", sender: "Ada" }]
    ])("holds what the schema takes: %s", (_, draft, expected) => {
      assert.deepStrictEqual(clear(Parcel, draft, "note"), expected)
      assert.isTrue(isTaken(Parcel, expected))
    })

    it("holds the empty choice when somebody chose it, and the schema takes it", () => {
      assert.deepStrictEqual(write(Parcel, box, "note", ""), { ...box, note: "" })
      const Mode = Schema.Union([
        Schema.Struct({ mode: Schema.optionalKey(Schema.Literal("a")) }),
        Schema.Struct({ mode: Schema.Literal("") })
      ])
      assert.deepStrictEqual(write(Mode, { mode: "a" }, "mode", ""), { mode: "" })
      assert.deepStrictEqual(clear(Mode, { mode: "a" }, "mode"), {})
    })

    it("takes the way with the least against it while another field is wrong", () => {
      assert.deepStrictEqual(clear(Parcel, { ...letter, sender: "" }, "note"), { ...letter, sender: "", note: null })
      assert.deepStrictEqual(clear(Parcel, { ...box, sender: "" }, "note"), { kind: "box", sender: "" })
    })

    it("reads what tells the branches apart at any depth and of any type", () => {
      const Deep = Schema.Union([
        Schema.Struct({ meta: Schema.Struct({ kind: Schema.Literal("a") }), note: Nullable }),
        Schema.Struct({ meta: Schema.Struct({ kind: Schema.Literal("b") }), note: Optional })
      ])
      assert.deepStrictEqual(clear(Deep, { meta: { kind: "b" }, note: "small" }, "note"), { meta: { kind: "b" } })
      const ByType = Schema.Union([
        Schema.Struct({ size: Schema.Finite, note: Nullable }),
        Schema.Struct({ size: Schema.Boolean, note: Optional })
      ])
      assert.deepStrictEqual(clear(ByType, { size: true, note: "small" }, "note"), { size: true })
      assert.deepStrictEqual(clear(ByType, { size: 1, note: "small" }, "note"), { size: 1, note: null })
    })

    it("keeps the first way of a schema that can't be asked", () => {
      const throws = Schema.makeFilter((): boolean => {
        throw new Error("not now")
      })
      assert.deepStrictEqual(clear(Parcel.check(throws), box, "note"), { ...box, note: null })
    })
  })

  describe("an emptied field, once the rest of the draft changes", () => {
    const after = (draft: unknown, ...edits: ReadonlyArray<readonly [path: string, value: unknown]>) =>
      edits.reduce((state, [path, value]) => change(Parcel, state, path, value), init(Parcel, draft)).draft

    it("is said again in the way of the branch it is on now", () => {
      assert.deepStrictEqual(after(letter, ["note", undefined], ["kind", "box"]), { kind: "box", sender: "Ada" })
      assert.deepStrictEqual(after(box, ["note", undefined], ["kind", "letter"]), { ...letter, note: null })
      assert.deepStrictEqual(
        after(box, ["note", undefined], ["kind", "letter"], ["kind", "box"], ["kind", "letter"]),
        { ...letter, note: null }
      )
    })

    it("stays as it is once somebody fills it in", () => {
      assert.deepStrictEqual(after(letter, ["note", undefined], ["note", "small"], ["kind", "box"]), box)
    })

    it("follows its row, and goes with it", () => {
      const Parcels = Schema.Struct({ parcels: Schema.Array(Parcel) })
      const start = init(Parcels, { parcels: [box, letter] })
      const emptied = change(Parcels, start, "parcels.1.note", undefined)
      const moved = change(Parcels, removeRow(Parcels, emptied, "parcels", 0), "parcels.0.kind", "box")
      assert.deepStrictEqual(moved.draft, { parcels: [{ kind: "box", sender: "Ada" }] })
      const gone = removeRow(Parcels, moved, "parcels", 0)
      assert.deepStrictEqual(rows(gone, "parcels"), [])
      assert.deepStrictEqual(gone.unclear, [])
    })
  })
}
