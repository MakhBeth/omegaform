/** Adds and takes out rows, in the state of a form or of a draft without one. */
import { Predicate, type SchemaAST as AST } from "effect"
import { child, get, has, isIndex, remove, segments, set } from "../path.ts"
import { fresh, start, write } from "./draft.ts"
import { changed, type Model, type Rules } from "./model.ts"
import { kindAt, rowIn } from "./read.ts"
import { keep, keysOf, without } from "./rows.ts"

/** Whether `path` is in a row that isn't there. The positions a schema requires are fields: people can fill them in. */
export const isNowhere = (ast: AST.AST, draft: unknown, path: string): boolean =>
  segments(path).some((key, depth, keys) => {
    const list = keys.slice(0, depth).join(".")
    return isIndex(key) && !has(draft, child(list, key))
      && Number(key) >= (kindAt(ast, list, draft)?.list?.elements.length ?? 0)
  })

/** Rows that come or go leave what people wrote in the others. */
const edited = (rules: Rules, model: Model, draft: unknown, list: string): Model => ({
  ...changed(rules, model, draft, list),
  edited: [...new Set([...model.edited, list])]
})

/** Adds a row at the end: `value` with what the schema gives the rest, or an empty one. */
export const addRow = (rules: Rules, model: Model, list: string, value?: unknown): Model => {
  const { keys, next, ...held } = keysOf(model, list)
  const kind = kindAt(rules.ast, list, model.draft)
  const type = kind?.list && rowIn(kind.list, keys.length)
  const made = type === undefined ? value : value === undefined ? fresh(type) : start(type, value)
  // A row without a value yet, such as a number, still has its place.
  const draft = set(model.draft, child(list, String(keys.length)), Predicate.isSymbol(made) ? undefined : made)
  return keep(edited(rules, model, draft, list), list, { ...held, keys: [...keys, next], next: next + 1 })
}

/** Takes out a row. An optional list left without rows is emptied. */
export const removeRow = (rules: Rules, model: Model, list: string, index: number): Model => {
  const rows = get(model.draft, list)
  if (!Array.isArray(rows) || !Number.isInteger(index) || index < 0 || index >= rows.length) return model
  const kind = kindAt(rules.ast, list, model.draft)
  const isEmptied = rows.length === 1 && kind !== undefined && (kind.optional || kind.nothing.length > 0)
  const draft = isEmptied
    ? write(rules.ast, model.draft, list, undefined, rules.choose)
    : remove(model.draft, child(list, String(index)))
  return { ...edited(rules, without(model, list, index), draft, list), checked: model.shown.length > 0 }
}
