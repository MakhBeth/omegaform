import { assert } from "@effect/vitest"
import { start } from "../../../src/core/form/draft.ts"
import { begin } from "../../../src/core/form/model.ts"
import { type Block, leavesOut, outline } from "../../../src/core/form/outline.ts"
import { placesAt } from "../../../src/core/form/read.ts"
import { segments } from "../../../src/core/path.ts"
import { isDrawable } from "../../../src/form/any.ts"
import { tests } from "../../core/outline.suite.ts"

/** Here each list counts its own rows. The test expects one count for the whole form, as today's has. */
const counted = (blocks: ReadonlyArray<Block>): ReadonlyArray<Block> => {
  const numbers = new Map<string, number>()
  const named = (path: string) =>
    segments(path).map((key, depth, keys) => {
      const number = numbers.get(keys.slice(0, depth + 1).join("."))
      return number === undefined ? key : `#${number}`
    }).join(".")
  const visit = (block: Block): Block => {
    const path = named(block.path)
    if (block.type === "section") return { ...block, path, blocks: block.blocks.map(visit) }
    if (block.type !== "list") return { ...block, path }
    for (const row of block.rows) numbers.set(row.path, numbers.size)
    const rows = block.rows.map((row) => ({ ...row, path: named(row.path), blocks: row.blocks.map(visit) }))
    return { ...block, path, rows }
  }
  return blocks.map(visit)
}

tests({
  blocksOf: ({ ast }, { drawn = [], initial, ...options } = {}) =>
    counted(outline(ast, begin(start(ast, initial)), { drawable: isDrawable, ...options, drawn: new Set(drawn) })),
  leftOut: ({ ast }, selection, names) =>
    names.map((name) => leavesOut(selection)(name, placesAt(ast, name, undefined)[0] ?? assert.fail(name)))
})
