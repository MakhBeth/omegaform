/** Rows nobody filled in: which ones they are, and a form without them. */
import { Equal, Predicate, Result, Schema, SchemaAST as AST } from "effect"
import { memoize } from "effect/Function"
import { child, get, nameOf, remove, segments, set } from "../path.ts"
import { checkFor, type Found } from "./check.ts"
import { empty, start } from "./draft.ts"
import type { Model } from "./model.ts"
import { endOf, isMixed, type Kind, kindOf, placesAt, valuesOf } from "./read.ts"
import { without } from "./rows.ts"
import { choose } from "./unions.ts"

/** The lists that lose their blank rows: all of them, or those named, such as `people.phones`. */
export type BlankRows = "all" | ReadonlyArray<string>

/** Which rows stay in each list that loses some. Lists and rows are named as on the page. */
export type KeptRows = ReadonlyMap<string, ReadonlyArray<number>>

export interface Filled {
  /** The draft without the rows nobody filled in. */
  readonly draft: unknown
  readonly kept: KeptRows
}

const inside = (ast: AST.AST, name: string, value: unknown): AST.AST | undefined => placesAt(ast, name, value)[0]

const hasFields = ({ leaves, structs }: Kind) => structs.length > 0 && leaves.length === 0

/** Whether it offers only choices: an empty text can be one of them. */
const isChoice = (kind: Kind) =>
  valuesOf(kind).length > 0 && !kind.leaves.some((leaf) => AST.isString(endOf(leaf)))

/** Whether `value` is empty, or still what the form started from. */
const isUntouched = (ast: AST.AST | undefined, value: unknown, from?: unknown): boolean => {
  if (value === undefined || value === null || Equal.equals(value, from)) return true
  const kind = ast && kindOf(ast)
  if (Array.isArray(value)) {
    return value.every((item: unknown, index) => {
      const row = ast && inside(ast, String(index), value)
      return row !== undefined && hasFields(kindOf(row)) ? isUntouchedRow(row, item) : isUntouched(row, item)
    })
  }
  if (Predicate.isObject(value)) {
    // Any other object is a value of its own, such as a file or a number half typed.
    if (ast === undefined || kind === undefined || !hasFields(kind)) return false
    const fields = Predicate.isObject(from) ? from : start(ast, {})
    return Object.entries(value).every(([name, field]) =>
      isUntouched(inside(ast, name, value), field, get(fields, name))
    )
  }
  return value === "" && (kind === undefined || !isChoice(kind))
}

/** Compared with what adding a row gives now: a default can change, or be made anew each time. */
const isUntouchedRow = (ast: AST.AST, row: unknown): boolean => isUntouched(ast, row, start(ast))

const holdsValue = (ast: AST.AST | undefined, value: unknown): boolean =>
  Array.isArray(value) || (Predicate.isObject(value) && ast !== undefined && hasFields(kindOf(ast)))
    ? Object.entries(value).some(([name, held]) => holdsValue(ast && inside(ast, name, value), held))
    : value !== undefined && value !== null && value !== ""

const checkOf = memoize((ast: AST.AST) => checkFor(Schema.make<Schema.Codec<unknown>>(ast)))

const cleared = (ast: AST.AST, draft: unknown, path: string) => empty(ast, draft, path, false, choose)

interface Visited {
  readonly value: unknown
  readonly rows: ReadonlyArray<readonly [list: string, rows: ReadonlyArray<number>]>
  /** An optional list left without rows is emptied, as when people take them out. */
  readonly isEmptied?: boolean
}

/** A draft without the rows a submit leaves out. */
export type Fill = (draft: unknown) => Filled

/** Leaves out the rows of fields nobody filled in. The positions of a tuple always stay. */
export const withoutBlank = (root: AST.AST, draft: unknown, lists: BlankRows): Filled => {
  const visit = (ast: AST.AST, value: unknown, path: string): Visited => {
    if (!Predicate.isObjectOrArray(value)) return { value, rows: [] }
    const fields = Object.entries(value).flatMap(([name, field]) => {
      const at = inside(ast, name, value)
      return at === undefined ? [] : [{ name, field, at, ...visit(at, field, child(path, name)) }]
    })
    const filled = fields.reduce(
      (left: unknown, { isEmptied, name, value }) =>
        isEmptied === true ? cleared(ast, left, name) : set(left, name, value),
      value
    )
    const rows = fields.flatMap(({ rows }) => rows)
    const kind = kindOf(ast)
    if (kind.list === undefined || isMixed(kind) || !(lists === "all" || lists.includes(nameOf(path)))) {
      return { value: filled, rows }
    }
    // A default or a "no" nobody chose looks like one people chose. In a row that lacks nothing, it is an answer.
    const kept = fields.filter(({ at, field, value }) =>
      !hasFields(kindOf(at)) || !isUntouchedRow(at, field)
      || (holdsValue(at, value) && Result.isSuccess(checkOf(at)(value)))
    )
    if (kept.length === fields.length) return { value: filled, rows }
    return {
      value: kept.map(({ name }) => get(filled, name)),
      rows: [[path, kept.map(({ name }) => Number(name))], ...kept.flatMap(({ rows }) => rows)],
      isEmptied: kept.length === 0 && (kind.nothing.length > 0 || kind.optional)
    }
  }
  const { isEmptied, rows, value } = visit(root, draft, "")
  return { draft: isEmptied === true ? cleared(root, draft, "") : value, kept: new Map(rows) }
}

/** Whether a path of the page is in no row left out. */
export const isKept = (kept: KeptRows, path: string): boolean =>
  segments(path).every((segment, depth, keys) =>
    kept.get(keys.slice(0, depth).join("."))?.includes(Number(segment)) ?? true
  )

/** The path on the page of one in the draft without the rows left out. */
export const onPagePath = (kept: KeptRows, path: string): string =>
  segments(path).reduce((page, segment) => child(page, String(kept.get(page)?.[Number(segment)] ?? segment)), "")

/** An error keeps the number its row has on the page, and what it counts are the rows that stay. */
export const onPage = ({ draft, kept }: Filled, found: Found): Found => {
  const path = onPagePath(kept, found.path)
  return kept.has(path) ? { ...found, path, held: get(draft, found.path) } : { ...found, path }
}

/** Takes the rows left out off the page. A list with no rows left is empty on purpose, not one nobody filled in. */
export const keepOnly = (model: Model, { draft, kept }: Filled): Model => {
  if (kept.size === 0) return model
  // From the inside out and from the last row to the first, so that the others keep their place until their turn.
  const lists = [...kept].toSorted(([a], [b]) => segments(b).length - segments(a).length)
  const left = lists.reduce((made, [list, rows]) => {
    const before = get(made.draft, list)
    const gone = Array.isArray(before) ? [...before.keys()].filter((index) => !rows.includes(index)) : []
    const next = gone.toReversed().reduce(
      (now, index) => ({ ...without(now, list, index), draft: remove(now.draft, child(list, String(index))) }),
      made
    )
    return rows.length === 0 ? { ...next, at: { ...next.at, given: { ...next.at["given"], [list]: true } } } : next
  }, model)
  return { ...left, draft }
}
