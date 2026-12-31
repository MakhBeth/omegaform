import { describe, expect, it } from "vitest"
import { addedUnused, addedUnusedSmall, entries, measure, unused, unusedSmall } from "../../bench/size.ts"

describe("what a form adds to a page", () => {
  it.each(Object.entries(entries))("%s stays within its limit and loads only what it uses", async (name, entry) => {
    expect((await measure(name, entry)).problems).toEqual([])
  }, 60_000)

  it.each(Object.entries(unused))("%s that nobody draws adds nothing", async (_, code) => {
    expect(await addedUnused(code)).toBe(0)
  }, 60_000)

  it.each(Object.entries(unusedSmall))("next to a small form, %s that nobody draws adds nothing", async (_, code) => {
    expect(await addedUnusedSmall(code)).toBe(0)
  }, 60_000)
})
