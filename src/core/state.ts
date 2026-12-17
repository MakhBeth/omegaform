import { Equal, Predicate } from "effect"
import { clear, initDraft, write } from "./draft.ts"
import { lookup, type Node } from "./meta.ts"
import { get, isIndex, put, remove, segments } from "./path.ts"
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

const child = (path: string, name: string): string => path === "" ? name : `${path}.${name}`

const keysAt = (rowKeys: RowKeys, keyPath: string): ReadonlyArray<string> | undefined =>
  Object.hasOwn(rowKeys, keyPath) ? rowKeys[keyPath] : undefined

/** The name of `path` in `RowKeys`: every row index replaced by the row's key. */
const keyPathOf = (rowKeys: RowKeys, path: string): string =>
  segments(path).reduce((keyPath, segment) => {
    const key = isIndex(segment) ? keysAt(rowKeys, keyPath)?.[Number(segment)] : undefined
    return child(keyPath, key === undefined ? segment : `#${key}`)
  }, "")

/** Gives every array in `draft` one key per row, keeping by position the keys it already had. */
const reconcile = (draft: unknown, before: RowKeys, nextKey: number): Pick<FormState, "rowKeys" | "nextKey"> => {
  const after: Record<string, ReadonlyArray<string>> = {}
  let next = nextKey
  let changed = false
  const visit = (value: unknown, keyPath: string): void => {
    if (Array.isArray(value)) {
      const known = keysAt(before, keyPath)
      // `Array.from` also visits the holes a write past the end leaves, so every position gets a key.
      const keys = known?.length === value.length ? known : Array.from(value, (_, index) => known?.[index] ?? String(next++))
      changed ||= keys !== known
      put(after, keyPath, keys)
      value.forEach((row, index) => visit(row, child(keyPath, `#${keys[index]}`)))
    } else if (Predicate.isObject(value)) {
      for (const [name, field] of Object.entries(value)) visit(field, child(keyPath, name))
    }
  }
  visit(draft, "")
  changed ||= Object.keys(after).length !== Object.keys(before).length
  return changed ? { rowKeys: after, nextKey: next } : { rowKeys: before, nextKey }
}

export const init = (root: Node, initial?: unknown): FormState => {
  const draft = initDraft(root, initial)
  return { draft, baseline: draft, submitted: false, edited: [], ...reconcile(draft, {}, 0) }
}

const edited = (state: FormState, path: string): ReadonlyArray<string> =>
  state.edited.includes(path) ? state.edited : [...state.edited, path]

const edit = (state: FormState, draft: unknown, path: string): FormState =>
  draft === state.draft
    ? state
    : { ...state, draft, edited: edited(state, path), ...reconcile(draft, state.rowKeys, state.nextKey) }

// Changing or emptying the tag of a union changes the whole union: its old fields go or lose their meaning.
const editedPath = (root: Node, draft: unknown, path: string): string => {
  const keys = segments(path)
  const parent = keys.slice(0, -1).join(".")
  return keys.at(-1) === "_tag" && lookup(root, parent, draft)?.type === "union" ? parent : path
}

export const change = (root: Node, state: FormState, path: string, value: unknown): FormState =>
  edit(state, write(root, state.draft, path, value), editedPath(root, state.draft, path))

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
  const rowPath = child(path, String(Array.isArray(current) ? current.length : 0))
  const row = lookup(root, rowPath, state.draft)
  return edit(state, write(root, state.draft, rowPath, row === undefined ? value : initDraft(row, value)), path)
}

/** Takes out a row. The rows after it move up and keep their keys. */
export const removeRow = (state: FormState, path: string, index: number): FormState => {
  const current = get(state.draft, path)
  if (!Array.isArray(current) || !Number.isInteger(index) || index < 0 || index >= current.length) return state
  const keyPath = keyPathOf(state.rowKeys, path)
  const keys = keysAt(state.rowKeys, keyPath) ?? []
  const gone = child(keyPath, `#${keys[index]}`)
  const rowKeys = Object.fromEntries(
    Object.entries(state.rowKeys)
      .filter(([name]) => name !== gone && !name.startsWith(`${gone}.`))
      .map(([name, rows]) => [name, name === keyPath ? rows.filter((_, row) => row !== index) : rows])
  )
  return { ...state, draft: remove(state.draft, child(path, String(index))), edited: edited(state, path), rowKeys }
}

export const rows = (state: FormState, path: string): ReadonlyArray<Row> =>
  (keysAt(state.rowKeys, keyPathOf(state.rowKeys, path)) ?? []).map((key, index) => ({
    key,
    index,
    path: child(path, String(index))
  }))

/**
 * The errors from the server still worth showing: not those on a path changed since the submit, or under
 * it. Adding or taking out a row changes the whole array.
 */
export const rejections = (state: FormState, rejected: ReadonlyArray<FieldError>): ReadonlyArray<FieldError> =>
  state.edited.length === 0
    ? rejected
    : rejected.filter(({ path }) =>
      !state.edited.some((changed) => changed === "" || path === changed || path.startsWith(`${changed}.`))
    )

export const isDirty = (state: FormState): boolean => !Equal.equals(state.draft, state.baseline)
