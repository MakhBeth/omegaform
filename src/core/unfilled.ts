import { Equal, Predicate, Result, Schema } from "effect"
import { memoize } from "effect/Function"
import { clear, initDraft } from "./draft.ts"
import { lookup, type Node } from "./meta.ts"
import { isMixed } from "./outline.ts"
import { around, child, get, nameOf, segments, set } from "./path.ts"
import { type FormState, rowPath } from "./state.ts"
import { issuesFor } from "./validate.ts"

/** The lists that lose their blank rows: all of them, or those named, such as `people.phones`. */
export type UnfilledRows = "all" | ReadonlyArray<string>

/** Which rows stay in each list that loses some. Lists and rows are named as on the page. */
export type KeptRows = ReadonlyMap<string, ReadonlyArray<number>>

export interface Filled {
  /** The draft without the rows nobody filled in. */
  readonly draft: unknown
  readonly kept: KeptRows
}

const hasFields = (node: Node) => node.type === "struct" || (node.type === "union" && node.leaf === undefined)

/** Whether `value` is empty, or still what the form started from. */
const isUntouched = (node: Node | undefined, value: unknown, start?: unknown): boolean => {
  if (value === undefined || value === null || Equal.equals(value, start)) return true
  if (Array.isArray(value)) {
    return value.every((item: unknown, index) => {
      const at = node && lookup(node, String(index), value)
      return at !== undefined && hasFields(at) ? isUntouchedRow(at, item) : isUntouched(at, item)
    })
  }
  if (Predicate.isObject(value)) {
    // Any other object is a value of its own, such as a file or a number half typed.
    if (node === undefined || !hasFields(node)) return false
    const fields = Predicate.isObject(start) ? start : initDraft(node, {})
    return Object.entries(value).every(([name, field]) =>
      isUntouched(lookup(node, name, value), field, get(fields, name))
    )
  }
  // An empty text can be an option people choose.
  return value === "" && node?.type !== "select"
}

/** Compared with what adding a row gives now: a default can change, or be made anew each time. */
const isUntouchedRow = (node: Node, row: unknown): boolean => isUntouched(node, row, initDraft(node))

const holdsValue = (node: Node | undefined, value: unknown): boolean =>
  Array.isArray(value) || (Predicate.isObject(value) && node !== undefined && hasFields(node))
    ? Object.entries(value).some(([name, inside]) => holdsValue(node && lookup(node, name, value), inside))
    : value !== undefined && value !== null && value !== ""

const validatorOf = memoize((node: Node) => issuesFor(Schema.make<Schema.Codec<unknown>>(node.ast)))

/** Leaves out the rows of fields nobody filled in. The positions of a tuple always stay. */
export const withoutUnfilled = (root: Node, draft: unknown, lists: UnfilledRows | undefined): Filled => {
  if (lists === undefined) return { draft, kept: new Map() }
  interface Visited {
    readonly value: unknown
    readonly rows: ReadonlyArray<readonly [list: string, rows: ReadonlyArray<number>]>
    /** An optional list left without rows is emptied, as when people take them out. */
    readonly isEmptied?: boolean
  }
  const visit = (node: Node, value: unknown, path: string): Visited => {
    if (!Predicate.isObjectOrArray(value)) return { value, rows: [] }
    const fields = Object.entries(value).flatMap(([name, field]) => {
      const at = lookup(node, name, value)
      return at === undefined ? [] : [{ name, field, at, ...visit(at, field, child(path, name)) }]
    })
    const filled = fields.reduce(
      (left: unknown, { isEmptied, name, value }) => isEmptied ? clear(node, left, name) : set(left, name, value),
      value
    )
    const rows = fields.flatMap(({ rows }) => rows)
    if (node.type !== "array" || isMixed(node) || !(lists === "all" || lists.includes(nameOf(path)))) {
      return { value: filled, rows }
    }
    // A default or a "no" nobody chose looks like one people chose. In a row that lacks nothing, it is an answer.
    const kept = fields.filter(({ at, field, value }) =>
      !hasFields(at) || !isUntouchedRow(at, field)
      || (holdsValue(at, value) && Result.isSuccess(validatorOf(at)(value)))
    )
    if (kept.length === fields.length) return { value: filled, rows }
    return {
      value: kept.map(({ name }) => get(filled, name)),
      rows: [[path, kept.map(({ name }) => Number(name))], ...kept.flatMap(({ rows }) => rows)],
      isEmptied: kept.length === 0 && (node.nullable !== false || node.optionalKey)
    }
  }
  const { isEmptied, rows, value } = visit(root, draft, "")
  return { draft: isEmptied ? clear(root, draft, "") : value, kept: new Map(rows) }
}

export const isKept = (kept: KeptRows, path: string): boolean =>
  segments(path).every((segment, depth, keys) =>
    kept.get(keys.slice(0, depth).join("."))?.includes(Number(segment)) ?? true
  )

/** The path on the page of one in the draft without the rows left out. */
export const onPage = (kept: KeptRows, path: string): string =>
  segments(path).reduce((page, segment) => child(page, String(kept.get(page)?.[Number(segment)] ?? segment)), "")

/** An error keeps the number its row has on the page. */
export const errorsOnPage = <T, E extends { readonly path: string }>(
  result: Result.Result<T, ReadonlyArray<E>>,
  kept: KeptRows
): Result.Result<T, ReadonlyArray<E>> =>
  kept.size === 0
    ? result
    : Result.mapError(result, (errors) => errors.map((error) => ({ ...error, path: onPage(kept, error.path) })))

/** Takes the rows left out off the page. A list with no rows left is empty on purpose, not one nobody filled in. */
export const keepOnly = (state: FormState, { draft, kept }: Filled): FormState => {
  if (kept.size === 0) return state
  const lists = [...kept].map(([path, rows]) => ({ list: rowPath(state.rowKeys, path), rows: new Set(rows) }))
  const gone = new Set(
    lists.flatMap(({ list, rows }) =>
      (state.rowKeys[list] ?? []).flatMap((key, index) => rows.has(index) ? [] : [child(list, `#${key}`)])
    )
  )
  const stays = (path: string) => !around(path).some((outer) => gone.has(outer))
  const emptied = lists.flatMap(({ list, rows }) => rows.size === 0 ? [list] : [])
  return {
    ...state,
    draft,
    rowKeys: Object.fromEntries(
      Object.entries(state.rowKeys)
        .filter(([list]) => stays(list))
        .map(([list, keys]) => [list, keys.filter((key) => stays(child(list, `#${key}`)))])
    ),
    blanks: [...new Set([...state.blanks.filter(stays), ...emptied])]
  }
}
