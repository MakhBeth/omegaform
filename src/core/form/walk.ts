import { Predicate, type SchemaAST as AST } from "effect"
import { get, set } from "../path.ts"
import { structOf } from "./draft.ts"
import { fieldsOf, type Kind, kindOf, rowIn } from "./read.ts"

/** Gives `value` itself back when `f` changes nothing. */
export const mapLeaves = (ast: AST.AST, value: unknown, f: (value: unknown, kind: Kind) => unknown): unknown => {
  const kind = kindOf(ast)
  const { list } = kind
  if (list !== undefined && Array.isArray(value)) {
    return value.reduce((made: unknown, row: unknown, index) => {
      const type = rowIn(list, index)
      return type === undefined ? made : set(made, String(index), mapLeaves(type, row, f))
    }, value)
  }
  const struct = Predicate.isObject(value) ? structOf(kind, value) : undefined
  if (struct === undefined) return f(value, kind)
  return [...fieldsOf(struct)].reduce((made: unknown, [name, type]) => {
    const before = get(value, name)
    const after = before === undefined ? before : mapLeaves(type, before, f)
    return after === before ? made : set(made, name, after)
  }, value)
}
