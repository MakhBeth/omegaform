import { Predicate, Result } from "effect"
import type { Node } from "./meta.ts"
import { child, get, segments } from "./path.ts"
import type { Session, Validate } from "./session.ts"
import { indexPath, removeRow, rows } from "./state.ts"

const isStruct = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Predicate.isObject(value) && Object.getPrototypeOf(value) === Object.prototype

const isNothing = (value: unknown): boolean =>
  value === undefined || value === null || value === "" || value === false
  || (Array.isArray(value) && value.length === 0)
  || (isStruct(value) && Object.values(value).every(isNothing))

type Row = Readonly<Record<string, unknown>>

/** What `make` takes: every row with nothing in it, or also the ones a rule names. */
export type UnfilledRows = "leaveOut" | ((row: Row) => boolean)

/** Whether a row of fields has nothing in it. A box nobody ticked counts as nothing. */
const isUnfilled = (row: unknown, rows: UnfilledRows): boolean =>
  isStruct(row) && (isNothing(row) || (rows !== "leaveOut" && rows(row)))

/**
 * Validates a draft without the rows nobody filled in. An error keeps the number its row has on the page, and what is
 * wrong with the list as a whole is found although a row is blank.
 */
export const withoutUnfilled = <T, E extends { readonly path: string }>(
  validate: Validate<T, E>,
  unfilledRows: UnfilledRows
): Validate<T, E> =>
  (draft) => {
    const kept = new Map<string, ReadonlyArray<number>>()
    const compact = (value: unknown, path: string): unknown => {
      if (Array.isArray(value)) {
        const filled = value
          .map((row: unknown, index) => ({ row, index }))
          .filter(({ row }) => !isUnfilled(row, unfilledRows))
        if (filled.length < value.length) kept.set(path, filled.map(({ index }) => index))
        return filled.map(({ row }, index) => compact(row, child(path, String(index))))
      }
      return isStruct(value)
        ? Object.fromEntries(Object.entries(value).map(([name, field]) => [name, compact(field, child(path, name))]))
        : value
    }
    const filled = compact(draft, "")
    if (kept.size === 0) return validate(draft)
    const onPage = (path: string) =>
      segments(path).reduce(
        ({ around, page }, segment) => ({
          around: child(around, segment),
          page: child(page, String(kept.get(around)?.[Number(segment)] ?? segment))
        }),
        { around: "", page: "" }
      ).page
    return Result.mapError(
      validate(filled),
      (errors) => errors.map((error) => ({ ...error, path: onPage(error.path) }))
    )
  }

/**
 * Takes the rows nobody filled in off the page. The last ones first, so that taking one out moves none of the others.
 */
export const removeUnfilled = <E extends { readonly path: string }>(
  root: Node,
  session: Session<E>,
  unfilledRows: UnfilledRows
): Session<E> => {
  const { state } = session
  const unfilled = Object.keys(state.rowKeys)
    .flatMap((list) => indexPath(state.rowKeys, list) ?? [])
    .flatMap((list) =>
      rows(state, list)
        .filter(({ path }) => isUnfilled(get(state.draft, path), unfilledRows))
        .map(({ index }) => ({ list, index }))
    )
    .reverse()
  return unfilled.length === 0
    ? session
    : { ...session, state: unfilled.reduce((left, { index, list }) => removeRow(root, left, list, index), state) }
}
