import { Array as Arr, Equal, Match, Option, pipe, Predicate } from "effect"
import { clear, initDraft, structAt, write } from "./draft.ts"
import { lookup, type Node } from "./meta.ts"
import { child, contains, get, has, isIndex, isRowKey, nameOf, remove, segments } from "./path.ts"
import type { FieldError } from "./validate.ts"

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
    startBlanks
  }
}

export const init = (root: Node, initial?: unknown): FormState => {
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
  state: FormState,
  draft: unknown,
  path: string,
  restarted?: (path: string, rows: unknown) => boolean
): FormState => {
  if (draft === state.draft) return state
  const keys = reconcile(draft, state.rowKeys, state.nextKey, restarted)
  return {
    ...state,
    draft,
    edited: edited(state, path),
    ...keys,
    blanks: keptBlanks(state, path, draft, keys.rowKeys)
  }
}

// Changing or emptying the tag of a union changes the whole union: its old fields go or lose their meaning.
const editedPath = (root: Node, draft: unknown, path: string): string => {
  const keys = segments(path)
  const parent = keys.slice(0, -1).join(".")
  return keys.at(-1) === "_tag" && lookup(root, parent, draft)?.type === "union" ? parent : path
}

/** Whether `path` is in a row that isn't there. The positions a schema requires are fields: people can fill them in. */
const isInMissingRow = (root: Node, draft: unknown, path: string): boolean =>
  segments(path).some((key, depth, keys) => {
    if (!isIndex(key) || has(draft, keys.slice(0, depth + 1).join("."))) return false
    const list = lookup(root, keys.slice(0, depth).join("."), draft)
    return list === undefined || (list.type === "array" && Number(key) >= list.elements.length)
  })

export const change = (root: Node, state: FormState, path: string, value: unknown): FormState => {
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
  return edit({ ...state, edited: kept }, draft, around, restarted)
}

/** Takes a whole draft as it is. `change` would give the emptied fields their defaults back. */
export const replace = (root: Node, state: FormState, draft: unknown): FormState =>
  edit(state, draft === undefined ? clear(root, state.draft, "") : draft, "")

export const clearField = (root: Node, state: FormState, path: string): FormState =>
  edit(state, clear(root, state.draft, path), editedPath(root, state.draft, path))

export const submit = (state: FormState): FormState => ({ ...state, submitted: true, edited: [] })

/** Back to the starting draft. Its rows get new keys, so nothing a renderer kept for a row survives. */
export const reset = ({ baseline, nextKey, startBlanks }: FormState): FormState =>
  startFrom(baseline, startBlanks, nextKey)

/** Starts again from a new `initial`. A list that is still the same keeps its row keys, and so the focus in it. */
export const follow = (root: Node, state: FormState, initial: unknown): FormState => {
  const next = init(root, initial)
  const isOther = (path: string, rows: unknown) => !Equal.equals(get(state.draft, path), rows)
  const keys = reconcile(next.draft, state.rowKeys, state.nextKey, isOther)
  return { ...next, ...keys, blanks: next.startBlanks.map((path) => rowPath(keys.rowKeys, path)) }
}

/** Whether `initial` holds the values this form started from or last saved. */
export const isBaseline = (root: Node, state: FormState, initial: unknown): boolean =>
  Equal.equals(init(root, initial).draft, state.baseline)

/** Whether a form that starts from `initial` starts where this one did. */
export const isStart = (root: Node, state: FormState, initial: unknown): boolean => {
  const { draft, startBlanks } = init(root, initial)
  return Equal.equals(draft, state.baseline) && Equal.equals(startBlanks, state.startBlanks)
}

/** What was `sent` is the new start. An edit made since then isn't saved, so the form stays dirty. */
export const saved = (state: FormState, sent: FormState): FormState => ({
  ...state,
  baseline: sent.draft,
  startBlanks: sent.blanks.flatMap((path) => indexPath(sent.rowKeys, path) ?? [])
})

/** The values around an edit made while a save was running. */
export interface EditWhileSaving<Values> {
  readonly sent: Values
  readonly current: Values
  readonly initial: Values
}

/** Like `follow`, but holds what `merge` makes of an edit made since the baseline. */
export const followEdited = <Values>(
  root: Node,
  state: FormState,
  initial: unknown,
  merge: (edit: EditWhileSaving<Values>) => Values
): FormState => {
  const { draft: baseline, startBlanks } = init(root, initial)
  // SAFETY: a draft holds what `initial` and the controls put in it.
  const edit = { sent: state.baseline, current: state.draft, initial: baseline } as EditWhileSaving<Values>
  const draft = merge(edit)
  const keys = reconcile(draft, state.rowKeys, state.nextKey)
  const blanks = [...state.blanks, ...startBlanks.map((path) => rowPath(keys.rowKeys, path))].filter((blank) => {
    const path = indexPath(keys.rowKeys, blank)
    return path !== undefined && has(draft, path)
  })
  return { ...state, draft, baseline, ...keys, blanks: Arr.dedupe(blanks), startBlanks }
}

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
      .filter(([name]) => !contains(gone, name))
      .map(([name, rows]) => [name, name === keyPath ? rows.filter((_, row) => row !== index) : rows])
  )
  const moved = { ...state, edited: followRows(state.rowKeys, rowKeys, state.edited) }
  const node = lookup(root, path, state.draft)
  const optional = node !== undefined && (node.nullable !== false || node.optionalKey)
  const draft = current.length === 1 && optional
    ? clear(root, state.draft, path)
    : remove(state.draft, child(path, String(index)))
  const blanks = state.blanks.filter((blank) => !contains(gone, blank))
  return { ...moved, draft, edited: edited(moved, path), rowKeys, blanks }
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
export const rejections = <E extends FieldError>(state: FormState, rejected: ReadonlyArray<E>): ReadonlyArray<E> =>
  rejected.filter(({ path }) =>
    !state.edited.some((changed) => contains(changed, path) || (path !== "" && contains(path, changed)))
  )

export const isDirty = (state: FormState): boolean => !Equal.equals(state.draft, state.baseline)

// A decoding default makes the key optional.
const hasDefault = (node: Node): boolean => node.optionalKey || node.ast.context?.constructorDefault !== undefined

const isMadeUp = (node: Node, value: unknown): boolean =>
  node.nullable === false
  && Match.value(node).pipe(
    Match.discriminators("type")({
      string: () => value === "",
      boolean: () => value === false,
      array: () => isEmptyList(value)
    }),
    Match.orElse(() => false)
  )

/** The paths, with the index, whose name `isOut` picks and whose value the form made up: `""`, `false` or `[]`. */
export const unfilled = (
  root: Node,
  state: FormState,
  isOut: (name: string, node: Node) => boolean
): ReadonlyArray<string> => {
  const blanks = new Set(state.blanks)
  // A list with a default, or that can be missing, covers its plain items: they have no name of their own.
  const visit = (node: Node, value: unknown, path: string, covered: boolean): ReadonlyArray<string> => {
    const given = covered || hasDefault(node) || node.nullable !== false
    if (isMadeUp(node, value)) {
      return !given && isOut(nameOf(path), node) && !blanks.has(rowPath(state.rowKeys, path)) ? [path] : []
    }
    if (node.type === "array") {
      return Array.isArray(value)
        ? value.flatMap((row: unknown, index) => {
            const item = node.elements[index] ?? node.rest
            return item === undefined ? [] : visit(item, row, child(path, String(index)), given)
          })
        : []
    }
    const struct = Predicate.isObject(value) ? structAt(node, value) : undefined
    return Object.entries(struct?.fields ?? {}).flatMap(([name, field]) =>
      visit(field, get(value, name), child(path, name), false)
    )
  }
  return visit(root, state.draft, "", false)
}
