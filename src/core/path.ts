import type { Redacted } from "effect"

type Leaf =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | null
  | undefined
  | Date
  | Blob
  | Redacted.Redacted<unknown>
  | ((...args: never) => unknown)

type Previous = [never, 0, 1, 2, 3, 4, 5, 6, 7]

/** Every dot path into `T`, containers included, up to eight segments deep. */
export type Path<T, Depth extends number = 8> = [Depth] extends [0] ? never
  : T extends Leaf ? never
  : T extends ReadonlyArray<infer Item> ? Step<`${number}`, Item, Depth>
  : { [K in keyof T & string]-?: Step<K, T[K], Depth> }[keyof T & string]

type Step<Key extends string, Value, Depth extends number> =
  | Key
  | `${Key}.${Path<Value, Previous[Depth] & number>}`

/** The value at `P`, as a union over the branches of `T` that have it. */
export type At<T, P extends string> = P extends "" ? T
  : P extends `${infer Head}.${infer Rest}` ? At<Member<T, Head>, Rest>
  : Member<T, P>

type Member<T, Key extends string> = T extends Leaf ? never
  : T extends ReadonlyArray<infer Item> ? Key extends `${number}` ? Item : never
  : Key extends keyof T ? T[Key]
  : never

const index = /^(?:0|[1-9]\d*)$/

/** Whether a path segment addresses a row. */
export const isIndex = (segment: string): boolean => index.test(segment)

export const segments = (path: string): ReadonlyArray<string> => path === "" ? [] : path.split(".")

const hasOwn = (value: unknown, key: string): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && Object.hasOwn(value, key) && (!Array.isArray(value) || isIndex(key))

export const has = (value: unknown, path: string): boolean => {
  let current = value
  for (const key of segments(path)) {
    if (!hasOwn(current, key)) return false
    current = current[key]
  }
  return true
}

/** The value at `path`, or `undefined` when a step is missing. `has` tells the two apart. */
export const get = (value: unknown, path: string): unknown => {
  let current = value
  for (const key of segments(path)) {
    if (!hasOwn(current, key)) return undefined
    current = current[key]
  }
  return current
}

const withEntry = (container: unknown, key: string, next: unknown): unknown => {
  if (Array.isArray(container) || (isIndex(key) && (container === null || typeof container !== "object"))) {
    const rows: Array<unknown> = Array.isArray(container) ? container.slice() : []
    rows[Number(key)] = next
    return rows
  }
  return { ...(typeof container === "object" ? container : undefined), [key]: next }
}

/** Replaces the value at `path`, creating the containers it needs. */
export const set = (value: unknown, path: string, next: unknown): unknown => {
  const go = (current: unknown, keys: ReadonlyArray<string>): unknown => {
    const [key, ...rest] = keys
    if (key === undefined) return next
    const present = hasOwn(current, key)
    const before = present ? current[key] : undefined
    const after = go(before, rest)
    return present && Object.is(before, after) ? current : withEntry(current, key, after)
  }
  return go(value, segments(path))
}

/** Takes out a key, or a row with the ones after it moving up. */
export const remove = (value: unknown, path: string): unknown => {
  const keys = segments(path)
  const key = keys.at(-1)
  if (key === undefined || !has(value, path)) return value
  const parentPath = keys.slice(0, -1).join(".")
  const parent = get(value, parentPath)
  const next = Array.isArray(parent)
    ? parent.filter((_, row) => row !== Number(key))
    : Object.fromEntries(Object.entries(parent as object).filter(([name]) => name !== key))
  return set(value, parentPath, next)
}
