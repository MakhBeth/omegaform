/** Goes through a value with its schema. */
import { Predicate, type SchemaAST as AST } from "effect"
import { get, set } from "../path.ts"
import { structOf } from "./draft.ts"
import { fieldsOf, type Kind, kindOf, rowIn } from "./read.ts"

/** `value` with `f` over everything that isn't a struct or a list. The same one when `f` changes nothing. */
export const mapLeaves = (ast: AST.AST, value: unknown, f: (value: unknown, kind: Kind) => unknown): unknown => {
  const kind = kindOf(ast)
  const { list } = kind
  if (list !== undefined && Array.isArray(value)) {
    return value.reduce((made: unknown, row: unknown, index) => {
      const type = rowIn(list, index)
      const after = type === undefined ? row : mapLeaves(type, row, f)
      return Object.is(after, row) ? made : set(made, String(index), after)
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
