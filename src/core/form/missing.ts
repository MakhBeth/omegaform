/** Fields that nobody can see and nobody gave a value: what is in them, the form made up. */
import { SchemaAST as AST } from "effect"
import { child, contains, get, has, isIndex, nameOf, segments } from "../path.ts"
import { isDate, structOf } from "./draft.ts"
import type { Model } from "./model.ts"
import { endOf, fieldsOf, type Kind, kindAt, kindOf, rowIn } from "./read.ts"
import { keysOf } from "./rows.ts"

/** `""`, `false` or `[]`, where the schema has no other way to say that there is nothing. */
const isMadeUp = ({ leaves: [leaf = []], list }: Kind, value: unknown): boolean => {
  const end = endOf(leaf)
  if (list !== undefined) return Array.isArray(value) && value.length === 0
  return (value === "" && AST.isString(end) && !leaf.some(isDate)) || (value === false && AST.isBoolean(end))
}

/** The fields whose name `isOut` picks, with a value the form made up. */
export const madeUpIn = (
  root: AST.AST,
  draft: unknown,
  isOut: (name: string, ast: AST.AST) => boolean
): ReadonlyArray<string> => {
  // A list with a default, or that can be missing, covers its plain items: they have no name of their own.
  const visit = (ast: AST.AST, value: unknown, path: string, isCovered: boolean): ReadonlyArray<string> => {
    const kind = kindOf(ast)
    const { list, nothing, optional } = kind
    // A decoding default makes the key optional.
    const isGiven = isCovered || optional || nothing.length > 0 || ast.context?.constructorDefault !== undefined
    if (isMadeUp(kind, value)) return !isGiven && isOut(nameOf(path), ast) ? [path] : []
    if (list !== undefined) {
      const rows: ReadonlyArray<unknown> = Array.isArray(value) ? value : []
      return rows.flatMap((row, index) => {
        const item = rowIn(list, index)
        return item === undefined ? [] : visit(item, row, child(path, String(index)), isGiven)
      })
    }
    const struct = structOf(kind, value)
    return struct === undefined || value === undefined || value === null
      ? []
      : [...fieldsOf(struct)].flatMap(([name, field]) => visit(field, get(value, name), child(path, name), false))
  }
  return visit(root, draft, "", false)
}

/** Where a row was at the start: its key is the index it had. A new one was nowhere. */
const atStart = (model: Model, path: string): string =>
  segments(path).reduce(({ before, now }, key) => {
    const row = isIndex(key) ? keysOf(model, now).keys[Number(key)] : undefined
    return { now: child(now, key), before: child(before, String(row ?? key)) }
  }, { now: "", before: "" }).before

/** Whether somebody gave the value at `path`: the page in `initial`, people, or a save before. */
export const isGiven = (ast: AST.AST, model: Model, initial: unknown, path: string): boolean => {
  const { at, baseline, edited } = model
  if (edited.includes(path)) return true
  // Another branch, or a section that came back, starts its fields again. Rows that come or go leave the others alone.
  const isRemade = edited.some((one) => contains(one, path) && kindAt(ast, one, model.draft)?.list === undefined)
  if (isRemade) return false
  if (path in (at["given"] ?? {})) return true
  const origin = at["origin"]?.[""]
  return origin !== "empty" && has(origin === "saved" ? baseline : initial, atStart(model, path))
}
