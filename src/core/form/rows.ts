/** The rows of a list keep their key when others go, and what the form keeps by path moves along with them. */
import { Array as Arr, type SchemaAST as AST } from "effect"
import { child, contains, get, has, isIndex, segments } from "../path.ts"
import type { Find, Model } from "./model.ts"
import { kindAt } from "./read.ts"

/** The keys of the rows in a list, which stay with their row when others go. */
export interface Keys {
  readonly keys: ReadonlyArray<number>
  readonly next: number
}

export const keysOf = ({ at, draft }: Model, list: string): Keys => {
  const rows = get(draft, list)
  const count = Array.isArray(rows) ? rows.length : 0
  // SAFETY: only this module writes here.
  const { keys, next } = (at["rows"]?.[list] ?? { keys: [], next: 0 }) as Keys
  // Rows that came in another way, such as from `initial`.
  const added = Arr.makeBy(Math.max(0, count - keys.length), (index) => next + index)
  return { keys: [...keys, ...added].slice(0, count), next: next + added.length }
}

/** A row is found by its key, `people.0#3` or `people.#3`. */
const find: Find = (model, path) => {
  let now = ""
  for (const segment of segments(path)) {
    const [index = "", key] = segment.split("#")
    const at = key === undefined ? index : String(keysOf(model, now).keys.indexOf(Number(key)))
    now = child(now, at)
    if (key !== undefined && !has(model.draft, now)) return undefined
  }
  return now
}

export const keep = (model: Model, list: string, keys: Keys): Model => ({
  ...model,
  at: { ...model.at, find: { "": find }, rows: { ...model.at["rows"], [list]: keys } }
})

/** Moves everything the form keeps by path, now that the row at `index` is out of `list`. */
export const without = (model: Model, list: string, index: number): Model => {
  const moved = (path: string): ReadonlyArray<string> => {
    if (path === list || !contains(list, path)) return [path]
    const [row, ...inside] = segments(list === "" ? path : path.slice(list.length + 1))
    if (Number(row) === index) return []
    return [[...segments(list), Number(row) > index ? Number(row) - 1 : row, ...inside].join(".")]
  }
  const { keys, next } = keysOf(model, list)
  const at = Object.fromEntries(
    Object.entries(model.at).map(([name, held]) => [
      name,
      Object.fromEntries(Object.entries(held).flatMap(([path, value]) => moved(path).map((to) => [to, value])))
    ])
  )
  return keep(
    {
      ...model,
      at,
      edited: model.edited.flatMap(moved),
      shown: model.shown.flatMap(moved)
    },
    list,
    { keys: keys.filter((_, row) => row !== index), next }
  )
}

/** The rows around a path, counted from 1: `2.1` for `users.1.phones.0.number`, and nothing outside any list. */
export const rowNumbers = (ast: AST.AST, draft: unknown, path: string): string => {
  const keys = segments(path)
  return keys.flatMap((key, depth) =>
    isIndex(key) && kindAt(ast, keys.slice(0, depth).join("."), draft)?.list?.rest.length === 1 ? [Number(key) + 1] : []
  ).join(".")
}

/** The last row taken out. */
export interface Removed {
  /** The state it was said in. An edit and a submit change these, and then it is old news. */
  readonly draft: unknown
  readonly shown: ReadonlyArray<string>
  readonly count: number
  readonly row: number
  readonly left: number
}

// SAFETY: only the rows write here.
export const removedIn = ({ at }: Model) => at["removed"]?.[""] as Removed | undefined

/** The last row taken out, until anything else happens. */
export const justRemoved = (model: Model): Removed | undefined => {
  const removed = removedIn(model)
  return removed?.draft === model.draft && removed?.shown === model.shown ? removed : undefined
}
