/** Fields that nobody can see and nobody gave a value: what is in them, the form made up. */
import { Equal, SchemaAST as AST } from "effect"
import { child, contains, get, has, isIndex, nameOf, segments } from "../path.ts"
import { isDate, isNothing, structOf } from "./draft.ts"
import type { Model, Rules } from "./model.ts"
import { endOf, fieldsOf, type Kind, kindOf, rowIn } from "./read.ts"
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

/** Where a row was at the start. A new one was nowhere. */
const atStart = (model: Model, path: string): string =>
  segments(path).reduce(({ before, now }, key) => {
    const { from, keys } = keysOf(model, now)
    const row = isIndex(key) ? keys[Number(key)] : undefined
    return { now: child(now, key), before: child(before, String(row === undefined ? key : from?.indexOf(row) ?? row)) }
  }, { now: "", before: "" }).before

/** Remembers what was emptied: what comes back there starts its fields again. */
export const remembering = (settle: Rules["settle"]): Rules["settle"] & {} => (ast, model, next, path) => {
  const { at, draft } = settle?.(ast, model, next, path) ?? { at: model.at, draft: next }
  return isNothing(get(draft, path)) ? { draft, at: { ...at, gone: { ...at["gone"], [path]: true } } } : { at, draft }
}

/** Whether somebody gave the value at `path`: the page in `initial`, people, or a save before. */
export const isGiven = ({ at, baseline, draft, ...model }: Model, initial: unknown, path: string): boolean => {
  if (model.edited.includes(path)) return true
  if (model.edited.some((one) => contains(one, path) && one in (at["gone"] ?? {}))) return false
  // Another branch may have the same field with the same value. One that started again has another.
  const isSame = (values: unknown, then: string) =>
    has(values, then) && Equal.equals(get(values, then), get(draft, path))
  const { given = {}, origin } = at
  if (path in given && Equal.equals(given[path], get(draft, path))) return true
  const source = origin?.[""] === "saved" ? baseline : initial
  return origin?.[""] !== "empty" && source !== undefined && isSame(source, atStart({ ...model, at, baseline, draft }, path))
}
