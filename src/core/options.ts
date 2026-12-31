import { Predicate } from "effect"
import type { Node } from "./meta.ts"
import type { Trans } from "./trans.ts"

declare const choice: unique symbol

/** A value of a list. Opaque, so a renderer of choices can only write one it got from `options`. */
export interface Choice {
  readonly [choice]: true
}

export type ChoiceValue = string | number | boolean | bigint

export interface ChoiceOption<V> {
  readonly value: V
  readonly label: string
}

export interface FieldOption {
  readonly value: Choice
  /** The value as text, for an attribute or a key. */
  readonly key: string
  readonly label: string
  /** The name of a button that takes the value out, such as "Remove Italy". */
  readonly remove: string
}

export interface ChoiceTexts {
  /** The name of a button that empties the field, such as "Clear Country". */
  readonly clear: string
  readonly noMatch: string
  readonly close: string
  readonly removed: string
}

export const isValue = (value: unknown): value is ChoiceValue & Choice =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value) || Predicate.isBigInt(value)

/** What a node lists, itself or in its rows. */
export const listed = (node: Node | undefined): ReadonlyArray<unknown> | undefined => {
  if (node?.type === "select") return node.options
  if (node?.type === "boolean") return [true, false]
  return node?.type === "array" && node.rest !== undefined ? listed(node.rest) : undefined
}

// Two values may read the same, such as 1 and "1".
const freeKey = (taken: ReadonlySet<string>, key: string): string =>
  taken.has(key) ? freeKey(taken, `${key}'`) : key

/** `undefined` for a field nobody chooses from. */
export const optionsFor = (
  declared: ReadonlyArray<unknown> | undefined,
  given: ReadonlyArray<ChoiceOption<unknown>> | undefined,
  held: unknown,
  trans: Trans | undefined
): ReadonlyArray<FieldOption> | undefined => {
  const labelOf = (value: unknown) => {
    if (value === true) return trans?.("form.yes") ?? "Yes"
    if (value === false) return trans?.("form.no") ?? "No"
    return value === "" ? trans?.("form.empty") ?? "Empty" : String(value)
  }
  const offered = given ?? declared?.map((value) => ({ value, label: labelOf(value) }))
  if (offered === undefined) return undefined
  const known = new Set(offered.map(({ value }) => value))
  // Drawn too, so that nothing people can't see gets submitted.
  const others = (Array.isArray(held) ? held : [held]).filter((value) =>
    !known.has(value) && (value !== "" || declared?.includes(""))
  )
  const all = [...offered, ...others.map((value: unknown) => ({ value, label: labelOf(value) }))]
  // The empty key is no choice.
  const [values, keys] = [new Set<ChoiceValue>(), new Set([""])]
  return all.flatMap(({ label, value }) => {
    // Two lists joined in a union may share a value.
    if (!isValue(value) || values.has(value)) return []
    const key = freeKey(keys, String(value))
    values.add(value)
    keys.add(key)
    return [{ value, key, label, remove: trans?.("form.remove", { label }) ?? `Remove ${label}` }]
  })
}

export const textsFor = (label: string, trans: Trans | undefined): ChoiceTexts => ({
  clear: trans?.("form.clear", { label }) ?? `Clear ${label}`,
  noMatch: trans?.("form.no_match") ?? "No option matches",
  close: trans?.("form.close") ?? "Close",
  removed: trans?.("form.removed") ?? "removed"
})
