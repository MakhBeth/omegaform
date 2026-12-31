/** The rows of a list keep their key when others go, and what the form keeps by path moves along with them. */
import { Array as Arr } from "effect"
import { contains, get, segments } from "../path.ts"
import type { Model } from "./model.ts"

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

export const keep = (model: Model, list: string, keys: Keys): Model => ({
  ...model,
  at: { ...model.at, rows: { ...model.at["rows"], [list]: keys } }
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
      shown: model.shown.flatMap(moved),
      unclear: model.unclear.flatMap(moved)
    },
    list,
    { keys: keys.filter((_, row) => row !== index), next }
  )
}
