import { Match, Option, Predicate, Record, Schema } from "effect"

const Special = Schema.Struct({ "~": Schema.Literals(["undefined", "bigint", "date"]), text: Schema.String })

const isSpecial = Schema.is(Special)

const special = (kind: typeof Special.Type["~"], text = "") => Option.some(Special.make({ "~": kind, text }))

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> => {
  if (!Predicate.isObject(value) || "~" in value) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** A value of a draft as JSON, or none for one JSON can't say, such as a file. */
export const toJson = (value: unknown): Option.Option<Schema.Json> => {
  if (value === null || Predicate.isString(value) || Predicate.isBoolean(value)) return Option.some(value)
  if (Predicate.isNumber(value)) return Number.isFinite(value) ? Option.some(value) : Option.none()
  // `null` and a missing key mean something else in a draft.
  if (value === undefined) return special("undefined")
  if (Predicate.isBigInt(value)) return special("bigint", String(value))
  if (Predicate.isDate(value)) {
    return Number.isNaN(value.getTime()) ? Option.none() : special("date", value.toISOString())
  }
  if (Array.isArray(value)) return Option.all(Array.from(value, toJson))
  return isPlain(value) ? Option.all(Record.map(value, toJson)) : Option.none()
}

export const fromJson = (json: Schema.Json): unknown => {
  if (isSpecial(json)) {
    return Match.value(json["~"]).pipe(
      Match.when("undefined", () => undefined),
      Match.when("bigint", () => BigInt(json.text)),
      Match.when("date", () => new Date(json.text)),
      Match.exhaustive
    )
  }
  if (Array.isArray(json)) return json.map(fromJson)
  // SAFETY: an object in JSON, and no array, has a JSON value under every key.
  return Predicate.isObject(json) ? Record.map(json as Readonly<Record<string, Schema.Json>>, fromJson) : json
}
