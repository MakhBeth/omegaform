import { Predicate, type Redacted } from "effect"

type Primitive = string | number | boolean | bigint | symbol | null | undefined

type AnyFunction = (...args: never) => unknown

type IsAny<T> = 0 extends 1 & T ? true : false

type IsMethod<T> = IsAny<T> extends true ? false
  : [NonNullable<T>] extends [never] ? false
  : NonNullable<T> extends AnyFunction ? true
  : false

type HasMethod<T> = true extends { [K in keyof T]-?: IsMethod<T[K]> }[keyof T] ? true : false

// The named keys of plain data. An object with methods, such as a Date, a URL or a Map, is one value to a form,
// and so is a Redacted. A record has no key to name before someone adds one.
type Fields<T> = IsAny<T> extends true ? {}
  : T extends Primitive | AnyFunction | Redacted.Redacted<unknown> ? {}
  : HasMethod<T> extends true ? {}
  : { [K in keyof T as FieldKey<K>]: T[K] }

type FieldKey<K> = string extends K ? never : number extends K ? never : K extends string | number ? `${K}` : never

type Previous = [never, 0, 1, 2, 3, 4, 5]

/** Every dot path into `T`, containers included, up to six segments deep. */
export type Path<T, Depth extends number = 6> = [Depth] extends [0] ? never
  : T extends ReadonlyArray<unknown> ? RowPath<T, Depth>
  : T extends unknown ? FieldPath<Fields<T>, Depth>
  : never

type RowPath<T extends ReadonlyArray<unknown>, Depth extends number> =
  | { [K in Position<T>]: Step<K, T[K], Depth> }[Position<T>]
  | (number extends T["length"] ? Step<`${number}`, Repeated<T>, Depth> : never)

type FieldPath<F, Depth extends number> = { [K in keyof F & string]-?: Step<K, F[K], Depth> }[keyof F & string]

type Position<T extends ReadonlyArray<unknown>> = Extract<keyof T, `${number}`>

type Repeated<T extends ReadonlyArray<unknown>> = T extends readonly [unknown, ...infer Rest] ? Repeated<Rest>
  : T[number]

type Step<Key extends string, Value, Depth extends number> =
  | Key
  | `${Key}.${Path<Value, Previous[Depth] & number>}`

/** The value at `P`, as a union over the branches of `T` that have it. */
export type At<T, P extends string> = P extends "" ? T
  : P extends `${infer Head}.${infer Rest}` ? At<Member<T, Head>, Rest>
  : Member<T, P>

type Member<T, Key extends string> = T extends ReadonlyArray<unknown> ? Key extends Position<T> ? T[Key]
    : Key extends `${infer Row extends number}` ? number extends T["length"] ? T[Row] : never
    : never
  : T extends unknown ? Key extends keyof Fields<T> ? Fields<T>[Key] : never
  : never

/** The value at `P` in each branch of a union with a `_tag`, one `[value]` per branch. Any other union stays whole. */
export type Each<T, P extends string> = [NonNullable<T>] extends [{ readonly _tag: unknown }]
  ? T extends unknown ? EachIn<T, P> : never
  : EachIn<T, P>

type EachIn<T, P extends string> = P extends `${infer Head}.${infer Rest}` ? Each<Member<T, Head>, Rest>
  : [Member<T, P>]

export type NoRows<P extends string> = P extends `${infer Head}.${infer Rest}`
  ? Head extends `${number}` ? NoRows<Rest> : NoRows<Rest> extends "" ? Head : `${Head}.${NoRows<Rest>}`
  : P extends `${number}` ? "" : P

type EndsInRow<P extends string> = P extends `${string}.${infer Rest}` ? EndsInRow<Rest>
  : P extends `${number}` ? true : false

/** Every path into `E` without row numbers: `people.name`, and not `people.0.name`. */
export type NamedPath<E> = Exclude<NoRows<Path<E>>, "">

/** The paths `K` stands for: `people.${number}.name` for `people.name`, and `links` alone for a list. */
export type PathAt<E, K extends string> = Path<E> extends infer P
  ? P extends string ? EndsInRow<P> extends true ? never : NoRows<P> extends K ? P : never : never
  : never

/** Whether a path segment addresses a row. */
export const isIndex = (segment: string): boolean => /^(?:0|[1-9]\d*)$/.test(segment)

/** Whether a path segment is the key of a row, `#3`. */
export const isRowKey = (segment: string): boolean => /^#\d+$/.test(segment)

export const segments = (path: string): ReadonlyArray<string> => path === "" ? [] : path.split(".")

/** `people.0.name` and `people.#3.name` as `people.name`. */
export const nameOf = (path: string): string =>
  segments(path).filter((segment) => !isIndex(segment) && !isRowKey(segment)).join(".")

export const child = (path: string, name: string): string => path === "" ? name : `${path}.${name}`

/** The path of what holds the value at `path`. */
export const parentOf = (path: string): string => segments(path).slice(0, -1).join(".")

export const contains = (around: string, path: string): boolean =>
  around === "" || path === around || path.startsWith(`${around}.`)

/** `path` and everything around it, from the outside: `""`, `people`, `people.0`. */
export const around = (path: string): ReadonlyArray<string> => {
  const keys = segments(path)
  return ["", ...keys.map((_, depth) => keys.slice(0, depth + 1).join("."))]
}

const hasOwn = (value: unknown, key: string): value is Readonly<Record<string, unknown>> =>
  Predicate.isObjectOrArray(value) && Object.hasOwn(value, key) && (!Array.isArray(value) || isIndex(key))

interface Held {
  readonly value: unknown
}

const find = (value: unknown, path: string): Held | undefined =>
  segments(path).reduce<Held | undefined>(
    (found, key) => found !== undefined && hasOwn(found.value, key) ? { value: found.value[key] } : undefined,
    { value }
  )

export const has = (value: unknown, path: string): boolean => find(value, path) !== undefined

/** The value at `path`, or `undefined` when a step is missing. `has` tells the two apart. */
export const get = (value: unknown, path: string): unknown => find(value, path)?.value

const withEntry = (container: unknown, key: string, next: unknown): unknown => {
  if (Array.isArray(container) || (isIndex(key) && !Predicate.isObjectOrArray(container))) {
    // Neither a spread nor `with`: they would fill in the rows that are missing.
    return Object.assign(Array.isArray(container) ? container.slice() : [], { [Number(key)]: next })
  }
  return { ...(Predicate.isObjectOrArray(container) ? container : undefined), [key]: next }
}

/** Replaces the value at `path`, creating the containers it needs. A key that isn't a row leaves an array as it is. */
export const set = (value: unknown, path: string, next: unknown): unknown => {
  const go = (current: unknown, keys: ReadonlyArray<string>): unknown => {
    const [key, ...rest] = keys
    if (key === undefined) return next
    if (Array.isArray(current) && !isIndex(key)) return current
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
  // SAFETY: `has` found `key` in `parent`, so `parent` is an object or an array, and the first branch takes an array.
  const next = Array.isArray(parent)
    ? parent.filter((_, row) => row !== Number(key))
    : Object.fromEntries(Object.entries(parent as object).filter(([name]) => name !== key))
  return set(value, parentPath, next)
}
