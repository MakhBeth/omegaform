/** Another branch of a union keeps the fields it can hold, and starts the rest again. */
import { Predicate, SchemaAST as AST } from "effect"
import { child, get, has, parentOf, remove, segments, set } from "../path.ts"
import { dayIn } from "./days.ts"
import { fill, fresh, isDate, structOf, write } from "./draft.ts"
import { isHalf } from "./half.ts"
import { endOf, fieldsOf, type Kind, kindAt, kindOf, rowIn, structsFor, valuesOf } from "./read.ts"
import { choose } from "./unions.ts"

/** Whether what a path holds was written in a field of text. */
type WasText = (path: string) => boolean

const holdsLeaf = (leaf: ReadonlyArray<AST.AST>, value: unknown, wasText: () => boolean): boolean => {
  const end = endOf(leaf)
  if (AST.isNumber(end)) return Predicate.isNumber(value) || Predicate.isTagged(value, "PendingNumber")
  if (AST.isBoolean(end)) return Predicate.isBoolean(value)
  if (leaf.some(isDate)) {
    if (isHalf(value)) return Predicate.isTagged(value, "PendingDate")
    return !AST.isString(end) || (Predicate.isString(value) && !Number.isNaN(Date.parse(String(dayIn(value)))))
  }
  if (!AST.isString(end)) return !isHalf(value)
  // Of half a date a text input shows nothing, and the submit would still report it.
  return Predicate.isString(value) || Predicate.isTagged(value, "PendingTime") || (Predicate.isTagged(value, "PendingDate") && wasText())
}

/** Whether the whole of `value` fits the schema. The fields it lacks don't count. */
export const holds = (ast: AST.AST, value: unknown, path: string, wasText: WasText): boolean => {
  const kind = kindOf(ast)
  const { leaves, list, nothing, structs } = kind
  if (value === null || value === undefined) return nothing.includes(value)
  if (structs.length > 0 && Predicate.isObject(value) && !isHalf(value)) {
    return structsFor(kind, value).some((struct) =>
      Object.entries(value).every(([name, field]) => {
        const type = fieldsOf(struct).get(name)
        return type === undefined || holds(type, field, child(path, name), wasText)
      }))
  }
  if (list !== undefined && Array.isArray(value)) {
    return value.every((row: unknown, index) => {
      const type = rowIn(list, index)
      return type !== undefined && (row === undefined || holds(type, row, child(path, String(index)), wasText))
    })
  }
  const options = valuesOf(kind)
  if (options.length > 0) return options.some((option) => option === value)
  // A page draws only the first of several types: what isn't finished yet belongs to that one.
  return (isHalf(value) ? leaves.slice(0, 1) : leaves).some((leaf) => holdsLeaf(leaf, value, () => wasText(path)))
}

const refit = (struct: AST.Objects, value: unknown, path: string, wasText: WasText): unknown =>
  [...fieldsOf(struct)].reduce((made: unknown, [name, type]) => {
    if (!has(value, name)) return made
    const at = child(path, name)
    const before = get(value, name)
    const inner = Predicate.isObject(before) && !isHalf(before) ? structOf(kindOf(type), before) : undefined
    const next = inner !== undefined
      ? refit(inner, before, at, wasText)
      : holds(type, before, at, wasText) ? before : fresh(type)
    return Predicate.isSymbol(next) ? remove(made, name) : set(made, name, next)
  }, value)

const isLeaf = (kind: Kind | undefined, is: (leaf: ReadonlyArray<AST.AST>) => boolean) =>
  kind?.leaves.slice(0, 1).some(is) === true
const isDay = (kind: Kind | undefined) => isLeaf(kind, (leaf) => leaf.some(isDate))

/** Writes the `_tag` at `path`, and refits the union around it. */
export const writeBranch = (ast: AST.AST, before: unknown, path: string, value: unknown): unknown => {
  const union = parentOf(path)
  const kind = kindAt(ast, union, before)
  const isNothing = value === undefined || value === null
  // No branch, in a union that can do without one.
  if (isNothing && kind?.isUnion === true && (kind.optional || kind.nothing.length > 0)) {
    return write(ast, before, union, undefined, choose)
  }
  const draft = write(ast, before, path, value, choose)
  const struct = kind && structOf(kind, get(draft, union))
  if (draft === before || kind === undefined || struct === undefined) return draft
  const wasText = (at: string) => {
    const left = kindAt(ast, at, before)
    if (left !== undefined) return isLeaf(left, (leaf) => AST.isString(endOf(leaf))) && !isDay(left)
    // Written in a branch before that one, and only the schema can still say which.
    const inner = segments(at).slice(segments(union).length).join(".")
    return kind.structs.every((other) => !isDay(kindAt(other, inner, get(draft, union))))
  }
  return write(ast, draft, union, fill(struct, refit(struct, get(draft, union), union, wasText)))
}
