/** What a schema offers to choose from. */
import { Result, SchemaAST as AST } from "effect"
import { parentOf } from "../path.ts"
import type { Check } from "./check.ts"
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

/** What is wrong with one item of such a list is wrong with the field, which shows all of them. */
export const onTheList = <T>(ast: AST.AST, check: Check<T>): Check<T> => (draft) =>
  Result.mapError(check(draft), (all) =>
    all.map((found) => {
      const path = parentOf(found.path)
      const around = kindAt(ast, path, draft)
      return around?.list !== undefined && listedIn(around) !== undefined ? { ...found, path } : found
    }))
