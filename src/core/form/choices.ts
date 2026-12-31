/** What a schema offers to choose from. */
import { Result, SchemaAST as AST } from "effect"
import { around, get } from "../path.ts"
import type { Check, Found } from "./check.ts"
import { endOf, type Kind, kindAt, kindOf, valuesOf } from "./read.ts"

/** What people can choose, in the field itself or in the rows of its list. */
export const listedIn = (kind: Kind | undefined): ReadonlyArray<unknown> | undefined => {
  if (kind === undefined) return undefined
  const [row] = kind.list?.rest ?? []
  if (row !== undefined) return listedIn(kindOf(row))
  const values = valuesOf(kind)
  if (values.length > 0) return values
  return kind.leaves.some((leaf) => AST.isBoolean(endOf(leaf))) ? [true, false] : undefined
}

/** What is wrong inside a list that one control draws is wrong with the list. */
export const onTheList = <T>(ast: AST.AST, check: Check<T>, isOne: (path: string) => boolean): Check<T> => {
  const moved = (draft: unknown) => (found: Found): Found => {
    const path = around(found.path).findLast((path) => isOne(path) && kindAt(ast, path, draft)?.list !== undefined)
    return path === undefined ? found : { held: get(draft, found.path), ...found, path }
  }
  return (draft, isTaken) => Result.mapError(check(draft, isTaken), (all) => all.map(moved(draft)))
}
