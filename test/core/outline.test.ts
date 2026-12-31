import { assert } from "@effect/vitest"
import { describe, lookup, type Node } from "../../src/core/meta.ts"
import { leavesOut, outline } from "../../src/core/outline.ts"
import { init } from "../../src/core/state.ts"
import { tests } from "./outline.suite.ts"

const drawable = (node: Node): boolean =>
  node.type === "array"
    ? node.rest?.type === "select"
    : ["string", "number", "boolean", "select"].includes(node.type) || (node.type === "date" && node.encoded !== "Date")

tests({
  blocksOf: (schema, { drawn = [], initial, ...options } = {}) => {
    const root = describe(schema)
    return outline(root, init(root, initial), { drawable, ...options, drawn: new Set(drawn) })
  },
  leftOut: (schema, selection, names) => {
    const root = describe(schema)
    return names.map((name) => leavesOut(selection)(name, lookup(root, name) ?? assert.fail(name)))
  }
})
