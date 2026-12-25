import { assert, describe, it } from "@effect/vitest"
import { get, has, nameOf, remove, segments, set } from "../../src/core/path.ts"

const value = { name: "Ada", address: { city: "London" }, users: [{ name: "a" }, { name: "b" }], gone: undefined }

describe("path", () => {
  it("splits on dots and treats the empty path as the root", () => {
    assert.deepStrictEqual(segments("users.0.name"), ["users", "0", "name"])
    assert.deepStrictEqual(segments(""), [])
    assert.strictEqual(get(value, ""), value)
    assert.isTrue(has(value, ""))
  })

  it("names a path without its rows", () => {
    assert.strictEqual(nameOf("people.0.name"), "people.name")
    assert.strictEqual(nameOf("people.#3.phones.#12.number"), "people.phones.number")
    assert.strictEqual(nameOf("links.#0"), "links")
    assert.strictEqual(nameOf("address.city"), "address.city")
    assert.strictEqual(nameOf(""), "")
  })

  it("reads nested values and array rows", () => {
    assert.strictEqual(get(value, "address.city"), "London")
    assert.strictEqual(get(value, "users.1.name"), "b")
    assert.isUndefined(get(value, "address.town"))
    assert.isUndefined(get(value, "name.length"))
    assert.isUndefined(get(null, "name"))
  })

  it("tells an absent key from a present undefined", () => {
    assert.isTrue(has(value, "gone"))
    assert.isFalse(has(value, "missing"))
    assert.isFalse(has(value, "users.2"))
  })

  it("sets without touching the original or its siblings", () => {
    const next = set(value, "address.city", "Paris") as typeof value
    assert.strictEqual(next.address.city, "Paris")
    assert.strictEqual(value.address.city, "London")
    assert.strictEqual(next.users, value.users)
  })

  it("sets a row in place", () => {
    assert.deepStrictEqual(set({ users: ["a", "b"] }, "users.1", "c"), { users: ["a", "c"] })
  })

  it("creates missing containers, also through null", () => {
    assert.deepStrictEqual(set({}, "address.city", "Rome"), { address: { city: "Rome" } })
    assert.deepStrictEqual(set({ address: null }, "address.city", "Rome"), { address: { city: "Rome" } })
    assert.deepStrictEqual(set({}, "users.0.name", "a"), { users: [{ name: "a" }] })
  })

  it("returns the same reference when nothing changes", () => {
    assert.strictEqual(set(value, "address.city", "London"), value)
    assert.strictEqual(remove(value, "address.town"), value)
    assert.strictEqual(remove(value, "users.9"), value)
    assert.notStrictEqual(set(value, "missing", undefined), value)
  })

  it("ignores writes to something that is not a row", () => {
    const rows = [1, 2]
    for (const path of ["01", "-1", "1e0", "first"]) {
      assert.strictEqual(set(rows, path, 3), rows, path)
      assert.isFalse(has(rows, path), path)
    }
    assert.deepStrictEqual(set({ rows }, "rows.first.name", 3), { rows })
  })

  it("removes keys and rows", () => {
    assert.deepStrictEqual(remove({ a: 1, b: { c: 1, d: 2 } }, "b.c"), { a: 1, b: { d: 2 } })
    assert.deepStrictEqual(remove({ users: ["a", "b", "c"] }, "users.1"), { users: ["a", "c"] })
  })

  it("never reads or writes inherited members", () => {
    assert.isFalse(has({}, "toString"))
    assert.isUndefined(get({}, "toString"))
    assert.isUndefined(get({}, "__proto__.polluted"))
    set({}, "__proto__.polluted", true)
    assert.isUndefined(({} as Record<string, unknown>)["polluted"])
    assert.isTrue(has(set({}, "__proto__.polluted", true), "__proto__.polluted"))
  })
})
