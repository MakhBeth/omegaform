import { Array as Arr, Equal, Option, pipe, Predicate } from "effect"
import type { FieldError } from "./check.ts"
import { clear, emptyAgain, initDraft, type Part, structOf, write } from "./draft.ts"
import { lookup, type Node } from "./meta.ts"
import { child, contains, get, has, isIndex, isRowKey, nameOf, parentOf, remove, segments } from "./path.ts"
import { fieldsOf, type Kind, kindAt, kindOf, placesAt, rowIn, typeOf } from "./steps.ts"

/**
 * The keys of the rows of every array in the draft. An array inside a row is named with that row's key
 * instead of its index, `users.0.phones` as `users.#3.phones`, so taking out a row leaves the others alone.
 */
export type RowKeys = Readonly<Record<string, ReadonlyArray<string>>>

export interface FormState {
  readonly draft: unknown
  /** The draft the form started from, or the last one saved, for `reset` and `isDirty`. */
  readonly baseline: unknown
  readonly submitted: boolean
  /** Paths changed since the last submit. */
  readonly edited: ReadonlyArray<string>
  readonly rowKeys: RowKeys
  /** The next row key to hand out. A key is never used twice. */
  readonly nextKey: number
  /** Where `initial` holds `""`, `false` or `[]` on purpose, with row keys. */
  readonly blanks: ReadonlyArray<string>
  /** The same for `baseline`, with indexes, for `reset`. */
  readonly startBlanks: ReadonlyArray<string>
  /** The emptied fields, with row keys, that branches of a union say in different ways. */
  readonly unclear: ReadonlyArray<string>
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

const rowIndex = (rowKeys: RowKeys, array: string, rowKey: string): Option.Option<string> =>
  pipe(
    keysAt(rowKeys, rowPath(rowKeys, array)) ?? [],
    Arr.findFirstIndex((key) => `#${key}` === rowKey),
    Option.map(String)
  )

/** The other way round. `undefined` when the row is gone. A path without keys comes back as it is. */
export const indexPath = (rowKeys: RowKeys, path: string): string | undefined =>
  pipe(
    segments(path),
    Arr.reduce(Option.some(""), (found, segment) =>
      Option.flatMap(found, (around) =>
        pipe(
          Option.liftPredicate(segment, Predicate.not(isRowKey)),
          Option.orElse(() => rowIndex(rowKeys, around, segment)),
          Option.map((name) => child(around, name))
        ))),
    Option.getOrUndefined
  )

/** The paths that still exist once the rows went from `before` to `after`, each following its row. */
export const followRows = (before: RowKeys, after: RowKeys, paths: Iterable<string>): ReadonlyArray<string> =>
  [...paths].flatMap((path) => indexPath(after, rowPath(before, path)) ?? [])

interface Visited {
  readonly value: unknown
  readonly keyPath: string
  readonly path: string
}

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
  type Found = ReadonlyArray<readonly [keyPath: string, keys: ReadonlyArray<string>]>
  const visitAll = (nextKey: number, inside: ReadonlyArray<Visited>): readonly [nextKey: number, found: Found] => {
    const [next, found] = Arr.mapAccum(inside, nextKey, visit)
    return [next, Arr.flatten(found)]
  }
  const visit = (nextKey: number, { keyPath, path, value }: Visited): readonly [nextKey: number, found: Found] => {
    if (Array.isArray(value)) {
      const known = restarted(path, value) ? undefined : keysAt(before, keyPath)
      const [afterKeys, keys] = known?.length === value.length
        ? [nextKey, known]
        : Arr.mapAccum(value, nextKey, (next, _, index) => {
            const kept = known?.[index]
            return kept === undefined ? [next + 1, String(next)] : [next, kept]
          })
      const [next, inside] = visitAll(
        afterKeys,
        // `map` would skip the positions of a tuple that nobody has filled in.
        Array.from(value, (row: unknown, index) => ({
          value: row,
          keyPath: child(keyPath, `#${keys[index]}`),
          path: child(path, String(index))
        }))
      )
      return [next, [[keyPath, keys], ...inside]]
    }
    return Predicate.isObject(value)
      ? visitAll(
          nextKey,
          Object.entries(value).map(([name, field]) => ({
            value: field,
            keyPath: child(keyPath, name),
            path: child(path, name)
          }))
        )
      : [nextKey, []]
  }
  const [next, found] = visit(nextKey, { value: draft, keyPath: "", path: "" })
  const same = found.length === Object.keys(before).length
    && found.every(([keyPath, keys]) => keysAt(before, keyPath) === keys)
  return same ? { rowKeys: before, nextKey } : { rowKeys: Object.fromEntries(found), nextKey: next }
}

const isEmptyList = (value: unknown): boolean => Array.isArray(value) && value.length === 0

const isBlank = (value: unknown): boolean => value === "" || value === false || isEmptyList(value)

// The values come from the draft, where a `Redacted` of `initial` is already open.
const blanksIn = (draft: unknown, initial: unknown): ReadonlyArray<string> => {
  const visit = (value: unknown, path: string): ReadonlyArray<string> => {
    if (isBlank(value)) return has(initial, path) ? [path] : []
    return Predicate.isObjectOrArray(value)
      ? Object.entries(value).flatMap(([name, inside]) => visit(inside, child(path, name)))
      : []
  }
  return initial === undefined ? [] : visit(draft, "")
}

const startFrom = (baseline: unknown, startBlanks: ReadonlyArray<string>, nextKey: number): FormState => {
  const keys = reconcile(baseline, {}, nextKey)
  return {
    draft: baseline,
    baseline,
    submitted: false,
    edited: [],
    ...keys,
    blanks: startBlanks.map((path) => rowPath(keys.rowKeys, path)),
    startBlanks,
    unclear: []
  }
}

export const init = (root: Part, initial?: unknown): FormState => {
  const draft = initDraft(root, initial)
  return startFrom(draft, blanksIn(draft, initial), 0)
}

/** Whether a union around `path` is on another branch. */
const isSwitched = (before: unknown, after: unknown, path: string): boolean =>
  segments(path).some((_, depth, keys) => {
    const tag = child(keys.slice(0, depth).join("."), "_tag")
    return get(before, tag) !== get(after, tag)
  })

/** The blanks still there after an edit at `path`, whatever they hold now, but not those another branch changed. */
const keptBlanks = (state: FormState, path: string, draft: unknown, rowKeys: RowKeys): ReadonlyArray<string> => {
  const changed = rowPath(state.rowKeys, path)
  return state.blanks.filter((blank) => {
    if (!contains(changed, blank)) return true
    const at = indexPath(rowKeys, blank)
    return at !== undefined && has(draft, at)
      && (get(draft, at) === get(state.draft, at) || !isSwitched(state.draft, draft, at))
  })
}

const edited = (state: FormState, path: string): ReadonlyArray<string> =>
  state.edited.includes(path) ? state.edited : [...state.edited, path]

const edit = (
  root: Part,
  state: FormState,
  written: unknown,
  path: string,
  restarted?: (path: string, rows: unknown) => boolean
): FormState => {
  if (written === state.draft) return state
  const before = state.unclear.flatMap((name) => name === path ? [] : indexPath(state.rowKeys, name) ?? [])
  const { draft, unclear } = emptyAgain(root, written, [...before, path])
  const keys = reconcile(draft, state.rowKeys, state.nextKey, restarted)
  return {
    ...state,
    draft,
    edited: edited(state, path),
    ...keys,
    blanks: keptBlanks(state, path, draft, keys.rowKeys),
    unclear: unclear.map((name) => rowPath(keys.rowKeys, name))
  }
}

// Changing or emptying the tag of a union changes the whole union: its old fields go or lose their meaning.
const editedPath = (root: Part, draft: unknown, path: string): string => {
  const parent = parentOf(path)
  return path === child(parent, "_tag") && kindAt(root.ast, parent, draft)?.type === "union" ? parent : path
}

/** Whether `path` is in a row that isn't there. The positions a schema requires are fields: people can fill them in. */
const isInMissingRow = (root: Part, draft: unknown, path: string): boolean =>
  segments(path).some((key, depth, keys) => {
    if (!isIndex(key) || has(draft, keys.slice(0, depth + 1).join("."))) return false
    const around = kindAt(root.ast, keys.slice(0, depth).join("."), draft)
    return around === undefined || (around.type === "array" && Number(key) >= (around.list?.elements.length ?? 0))
  })

export const change = (root: Part, state: FormState, path: string, value: unknown): FormState => {
  if (isInMissingRow(root, state.draft, path)) return state
  const around = editedPath(root, state.draft, path)
  // A list that restarted with its branch is another list, so nothing a renderer kept for its rows survives.
  const restarted = around === path
    ? undefined
    : (list: string, rows: unknown) => contains(around, list) && get(state.draft, list) !== rows
  const draft = write(root, state.draft, path, value)
  if (draft === state.draft) return state
  // Nobody has written in a field that started again. Only a new branch keeps some of its fields.
  const kept = state.edited.filter((name) =>
    !contains(around, name) || (around !== path && get(draft, name) === get(state.draft, name))
  )
  return edit(root, { ...state, edited: kept }, draft, around, restarted)
}

/** Takes a whole draft as it is. `change` would give the emptied fields their defaults back. */
export const replace = (root: Part, state: FormState, draft: unknown): FormState =>
  edit(root, state, draft === undefined ? clear(root, state.draft, "") : draft, "")

export const clearField = (root: Part, state: FormState, path: string): FormState =>
  edit(root, state, clear(root, state.draft, path), editedPath(root, state.draft, path))

export const submit = (state: FormState): FormState => ({ ...state, submitted: true, edited: [] })

/** Back to the starting draft. Its rows get new keys, so nothing a renderer kept for a row survives. */
export const reset = ({ baseline, nextKey, startBlanks }: FormState): FormState =>
  startFrom(baseline, startBlanks, nextKey)

/** Starts again from a new `initial`. A list that is still the same keeps its row keys, and so the focus in it. */
export const follow = (root: Part, state: FormState, initial: unknown): FormState => {
  const next = init(root, initial)
  const isOther = (path: string, rows: unknown) => !Equal.equals(get(state.draft, path), rows)
  const keys = reconcile(next.draft, state.rowKeys, state.nextKey, isOther)
  return { ...next, ...keys, blanks: next.startBlanks.map((path) => rowPath(keys.rowKeys, path)) }
}

/** Whether `initial` holds the values this form started from or last saved. */
export const isBaseline = (root: Part, state: FormState, initial: unknown): boolean =>
  Equal.equals(init(root, initial).draft, state.baseline)

/** Whether a form that starts from `initial` starts where this one did. */
export const isStart = (root: Part, state: FormState, initial: unknown): boolean => {
  const { draft, startBlanks } = init(root, initial)
  return Equal.equals(draft, state.baseline) && Equal.equals(startBlanks, state.startBlanks)
}

/** What was `sent` is the new start. An edit made since then isn't saved, so the form stays dirty. */
export const saved = (state: FormState, sent: FormState): FormState => ({
  ...state,
  baseline: sent.draft,
  startBlanks: sent.blanks.flatMap((path) => indexPath(sent.rowKeys, path) ?? [])
})

/** Adds a row at the end of the array at `path`: `value` completed with initial values, or a fresh row. */
export const addRow = (root: Part, state: FormState, path: string, value?: unknown): FormState => {
  const current = get(state.draft, path)
  const added = child(path, String(Array.isArray(current) ? current.length : 0))
  const [row] = placesAt(root.ast, added, state.draft)
  const made = row === undefined ? value : initDraft({ ast: row }, value)
  return edit(root, state, write(root, state.draft, added, made), path)
}

/** Takes out a row. The rows after it move up and keep their keys. An optional list left without rows is emptied. */
export const removeRow = (root: Part, state: FormState, path: string, index: number): FormState => {
  const current = get(state.draft, path)
  if (!Array.isArray(current) || !Number.isInteger(index) || index < 0 || index >= current.length) return state
  const keyPath = rowPath(state.rowKeys, path)
  const keys = keysAt(state.rowKeys, keyPath) ?? []
  const gone = child(keyPath, `#${keys[index]}`)
  const rowKeys = Object.fromEntries(
    Object.entries(state.rowKeys)
      .filter(([name]) => !contains(gone, name))
      .map(([name, rows]) => [name, name === keyPath ? rows.filter((_, row) => row !== index) : rows])
  )
  const moved = { ...state, edited: followRows(state.rowKeys, rowKeys, state.edited) }
  const kind = kindAt(root.ast, path, state.draft)
  const optional = kind !== undefined && (kind.nothing.length > 0 || kind.optional)
  const draft = current.length === 1 && optional
    ? clear(root, state.draft, path)
    : remove(state.draft, child(path, String(index)))
  const isThere = (name: string) => !contains(gone, name)
  return {
    ...moved,
    draft,
    edited: edited(moved, path),
    rowKeys,
    blanks: state.blanks.filter(isThere),
    unclear: state.unclear.filter(isThere)
  }
}

/** The rows around a path, counted from 1: `"2.1"` for `users.1.phones.0.number`, and `""` outside any list. */
export const rowNumbers = (root: Part, draft: unknown, path: string): string => {
  const keys = segments(path)
  return keys.flatMap((key, depth) => {
    const around = isIndex(key) ? kindAt(root.ast, keys.slice(0, depth).join("."), draft) : undefined
    return around?.type === "array" && around.list?.rest.length === 1 ? [Number(key) + 1] : []
  }).join(".")
}

export const rows = (state: FormState, path: string): ReadonlyArray<Row> =>
  (keysAt(state.rowKeys, rowPath(state.rowKeys, path)) ?? []).map((key, index) => ({
    key,
    index,
    path: child(path, String(index))
  }))

/** Hides those on a changed path, inside it or around it. Adding or taking out a row changes the whole array. */
export const rejections = <E extends FieldError>(state: FormState, rejected: ReadonlyArray<E>): ReadonlyArray<E> =>
  rejected.filter(({ path }) =>
    !state.edited.some((changed) => contains(changed, path) || (path !== "" && contains(path, changed)))
  )

export const isDirty = (state: FormState): boolean => !Equal.equals(state.draft, state.baseline)

const isMadeUp = (kind: Kind, value: unknown): boolean => {
  if (kind.nothing.length > 0) return false
  if (kind.type === "array") return isEmptyList(value)
  const type = typeOf(kind)
  return (type === "string" && value === "") || (type === "boolean" && value === false)
}

/** The paths, with the index, whose name `isOut` picks and whose value the form made up: `""`, `false` or `[]`. */
export const unfilled = (
  root: Node,
  state: FormState,
  isOut: (name: string, node: Node) => boolean
): ReadonlyArray<string> => {
  const blanks = new Set(state.blanks)
  const isMissing = (path: string) => {
    const node = lookup(root, path, state.draft)
    return node !== undefined && isOut(nameOf(path), node) && !blanks.has(rowPath(state.rowKeys, path))
  }
  // A list with a default, or that can be missing, covers its plain items: they have no name of their own.
  const visit = (ast: Part["ast"], value: unknown, path: string, covered: boolean): ReadonlyArray<string> => {
    const kind = kindOf(ast)
    // A decoding default makes the key optional.
    const given = covered || kind.optional || ast.context?.constructorDefault !== undefined || kind.nothing.length > 0
    if (isMadeUp(kind, value)) return !given && isMissing(path) ? [path] : []
    if (kind.type === "array") {
      return Array.isArray(value)
        ? value.flatMap((row: unknown, index) => {
            const item = rowIn(kind.list, index)
            return item === undefined ? [] : visit(item, row, child(path, String(index)), given)
          })
        : []
    }
    const struct = Predicate.isObject(value) ? structOf(kind, value) : undefined
    return struct === undefined
      ? []
      : [...fieldsOf(struct)].flatMap(([name, field]) => visit(field, get(value, name), child(path, name), false))
  }
  return visit(root.ast, state.draft, "", false)
}
