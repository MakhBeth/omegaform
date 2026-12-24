import { Equal, Predicate } from "effect"
import { clear, initDraft, write } from "./draft.ts"
import { lookup, type Node } from "./meta.ts"
import { child, contains, get, isIndex, put, remove, segments } from "./path.ts"
import type { FieldError } from "./validate.ts"

/**
 * The keys of the rows of every array in the draft. An array inside a row is named with that row's key
 * instead of its index, `users.0.phones` as `users.#3.phones`, so taking out a row leaves the others alone.
 */
export type RowKeys = Readonly<Record<string, ReadonlyArray<string>>>

export interface FormState {
  readonly draft: unknown
  /** The draft the form started from, for `reset` and `isDirty`. */
  readonly baseline: unknown
  readonly submitted: boolean
  /** Paths changed since the last submit. */
  readonly edited: ReadonlyArray<string>
  readonly rowKeys: RowKeys
  /** The next row key to hand out. A key is never used twice. */
  readonly nextKey: number
}

export interface Row {
  readonly key: string
  readonly index: number
  readonly path: string
}

const keysAt = (rowKeys: RowKeys, keyPath: string): ReadonlyArray<string> | undefined =>
  Object.hasOwn(rowKeys, keyPath) ? rowKeys[keyPath] : undefined

/** `users.0.phones.1` as `users.#3.phones.#5`, the name an array has in `RowKeys`. */
export const rowPath = (rowKeys: RowKeys, path: string): string =>
  segments(path).reduce((keyPath, segment) => {
    const key = isIndex(segment) ? keysAt(rowKeys, keyPath)?.[Number(segment)] : undefined
    return child(keyPath, key === undefined ? segment : `#${key}`)
  }, "")

/** The other way round. `undefined` when the row is gone. A path without keys comes back as it is. */
export const indexPath = (rowKeys: RowKeys, path: string): string | undefined => {
  if (!path.includes("#")) return path
  const indexes: Array<string> = []
  let keyPath = ""
  for (const segment of segments(path)) {
    const keys = keysAt(rowKeys, keyPath)
    const index = /^#\d+$/.test(segment) ? String(keys?.indexOf(segment.slice(1)) ?? -1) : segment
    if (index === "-1") return undefined
    const key = isIndex(index) ? keys?.[Number(index)] : undefined
    indexes.push(index)
    keyPath = child(keyPath, key === undefined ? index : `#${key}`)
  }
  return indexes.join(".")
}

/** The paths that still exist once the rows went from `before` to `after`, each following its row. */
export const followRows = (before: RowKeys, after: RowKeys, paths: Iterable<string>): ReadonlyArray<string> =>
  [...paths].flatMap((path) => indexPath(after, rowPath(before, path)) ?? [])

/**
 * Gives every array in `draft` one key per row, keeping by position the keys it already had, except where
 * `restarted` says so.
 */
const reconcile = (
  draft: unknown,
  before: RowKeys,
  nextKey: number,
  restarted: (path: string, rows: unknown) => boolean = () => false
): Pick<FormState, "rowKeys" | "nextKey"> => {
  const after: Record<string, ReadonlyArray<string>> = {}
  let next = nextKey
  let changed = false
  const visit = (value: unknown, keyPath: string, path: string): void => {
    if (Array.isArray(value)) {
      const known = restarted(path, value) ? undefined : keysAt(before, keyPath)
      const keys = known?.length === value.length ? known : value.map((_, index) => known?.[index] ?? String(next++))
      changed ||= keys !== known
      put(after, keyPath, keys)
      value.forEach((row, index) => visit(row, child(keyPath, `#${keys[index]}`), child(path, String(index))))
    } else if (Predicate.isObject(value)) {
      for (const [name, field] of Object.entries(value)) visit(field, child(keyPath, name), child(path, name))
    }
  }
  visit(draft, "", "")
  changed ||= Object.keys(after).length !== Object.keys(before).length
  return changed ? { rowKeys: after, nextKey: next } : { rowKeys: before, nextKey }
}

export const init = (root: Node, initial?: unknown): FormState => {
  const draft = initDraft(root, initial)
  return { draft, baseline: draft, submitted: false, edited: [], ...reconcile(draft, {}, 0) }
}

const edited = (state: FormState, path: string): ReadonlyArray<string> =>
  state.edited.includes(path) ? state.edited : [...state.edited, path]

const edit = (
  state: FormState,
  draft: unknown,
  path: string,
  restarted?: (path: string, rows: unknown) => boolean
): FormState =>
  draft === state.draft
    ? state
    : { ...state, draft, edited: edited(state, path), ...reconcile(draft, state.rowKeys, state.nextKey, restarted) }

// Changing or emptying the tag of a union changes the whole union: its old fields go or lose their meaning.
const editedPath = (root: Node, draft: unknown, path: string): string => {
  const keys = segments(path)
  const parent = keys.slice(0, -1).join(".")
  return keys.at(-1) === "_tag" && lookup(root, parent, draft)?.type === "union" ? parent : path
}

export const change = (root: Node, state: FormState, path: string, value: unknown): FormState => {
  const around = editedPath(root, state.draft, path)
  // A list that restarted with its branch is another list, so nothing a renderer kept for its rows survives.
  const restarted = around === path
    ? undefined
    : (list: string, rows: unknown) => contains(around, list) && get(state.draft, list) !== rows
  const draft = write(root, state.draft, path, value)
  // Nobody has written in a field that started again.
  const kept = state.edited.filter((name) => !contains(around, name) || get(draft, name) === get(state.draft, name))
  return edit(around === path ? state : { ...state, edited: kept }, draft, around, restarted)
}

export const clearField = (root: Node, state: FormState, path: string): FormState =>
  edit(state, clear(root, state.draft, path), editedPath(root, state.draft, path))

export const submit = (state: FormState): FormState => ({ ...state, submitted: true, edited: [] })

/** Back to the starting draft. Its rows get new keys, so nothing a renderer kept for a row survives. */
export const reset = (state: FormState): FormState => ({
  ...state,
  draft: state.baseline,
  submitted: false,
  edited: [],
  ...reconcile(state.baseline, {}, state.nextKey)
})

/** Adds a row at the end of the array at `path`: `value` completed with initial values, or a fresh row. */
export const addRow = (root: Node, state: FormState, path: string, value?: unknown): FormState => {
  const current = get(state.draft, path)
  const added = child(path, String(Array.isArray(current) ? current.length : 0))
  const row = lookup(root, added, state.draft)
  return edit(state, write(root, state.draft, added, row === undefined ? value : initDraft(row, value)), path)
}

/** Takes out a row. The rows after it move up and keep their keys. An optional list left without rows is emptied. */
export const removeRow = (root: Node, state: FormState, path: string, index: number): FormState => {
  const current = get(state.draft, path)
  if (!Array.isArray(current) || !Number.isInteger(index) || index < 0 || index >= current.length) return state
  const keyPath = rowPath(state.rowKeys, path)
  const keys = keysAt(state.rowKeys, keyPath) ?? []
  const gone = child(keyPath, `#${keys[index]}`)
  const rowKeys = Object.fromEntries(
    Object.entries(state.rowKeys)
      .filter(([name]) => name !== gone && !name.startsWith(`${gone}.`))
      .map(([name, rows]) => [name, name === keyPath ? rows.filter((_, row) => row !== index) : rows])
  )
  const moved = { ...state, edited: followRows(state.rowKeys, rowKeys, state.edited) }
  const node = lookup(root, path, state.draft)
  const optional = node !== undefined && (node.nullable !== false || node.optionalKey)
  const draft = current.length === 1 && optional
    ? clear(root, state.draft, path)
    : remove(state.draft, child(path, String(index)))
  return { ...moved, draft, edited: edited(moved, path), rowKeys }
}

/** The rows around a path, counted from 1: `"2.1"` for `users.1.phones.0.number`, and `""` outside any list. */
export const rowNumbers = (root: Node, draft: unknown, path: string): string => {
  const keys = segments(path)
  return keys.flatMap((key, depth) => {
    const list = isIndex(key) ? lookup(root, keys.slice(0, depth).join("."), draft) : undefined
    return list?.type === "array" && list.rest !== undefined ? [Number(key) + 1] : []
  }).join(".")
}

export const rows = (state: FormState, path: string): ReadonlyArray<Row> =>
  (keysAt(state.rowKeys, rowPath(state.rowKeys, path)) ?? []).map((key, index) => ({
    key,
    index,
    path: child(path, String(index))
  }))

/** Hides those on a changed path, inside it or around it. Adding or taking out a row changes the whole array. */
export const rejections = (state: FormState, rejected: ReadonlyArray<FieldError>): ReadonlyArray<FieldError> =>
  rejected.filter(({ path }) =>
    !state.edited.some((changed) => contains(changed, path) || (path !== "" && contains(path, changed)))
  )

export const isDirty = (state: FormState): boolean => !Equal.equals(state.draft, state.baseline)
