/** The state of a form as JSON, so the browser goes on from what the server drew. */
import { Predicate, Schema, SchemaTransformation } from "effect"
import { child } from "../path.ts"

type Holder = Readonly<Record<string, unknown>> | ReadonlyArray<unknown>

const eachIn = (value: Holder, f: (value: unknown, name: string) => unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, (item, index) => f(item, String(index)))
    : Object.fromEntries(Object.entries(value).map(([name, field]) => [name, f(field, name)]))

const isPlain = (value: Holder) => Object.getPrototypeOf(value) === Object.prototype && !("~" in value)

/** `null` and a missing key don't mean `undefined`, so what JSON can't say goes as `{ "~": its text }`. */
const toJson = (value: unknown, path = ""): unknown => {
  if (value === undefined) return { "~": "" }
  if (Predicate.isBigInt(value)) return { "~": `n${value}` }
  if (Predicate.isDate(value)) return { "~": value.toISOString() }
  if (value === null || Predicate.isString(value) || Predicate.isBoolean(value) || Number.isFinite(value)) return value
  if (Array.isArray(value) || (Predicate.isObject(value) && isPlain(value))) {
    return eachIn(value, (field, name) => toJson(field, child(path, name)))
  }
  // The browser then draws the form from the start.
  throw new Error(`JSON can't say what is at "${path}", such as a file`)
}

const fromJson = (json: unknown): unknown => {
  if (!Predicate.isObjectOrArray(json)) return json
  if (!("~" in json)) return eachIn(json, fromJson)
  const text = String(json["~"])
  return text === "" ? undefined : text.startsWith("n") ? BigInt(text.slice(1)) : new Date(text)
}

/** Any state of plain values. */
export const plain = <T>() =>
  Schema.declare((_): _ is T => true, {
    toCodecJson: () =>
      Schema.link<T>()(
        Schema.Any,
        SchemaTransformation.transform({
          // SAFETY: the page that sends it wrote it with `toJson`.
          decode: (json) => fromJson(json) as T,
          encode: (value) => toJson(value)
        })
      )
  })
