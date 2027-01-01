import { Predicate, type SchemaIssue } from "effect"
import { get } from "../path.ts"
import type { Messages as Texts, Params, ValidationKey } from "../trans.ts"
import type { Kind } from "./read.ts"

export type Said =
  | { readonly key: ValidationKey; readonly params?: Params }
  | { readonly message: string; readonly key?: string; readonly params?: Params }

export interface Facts {
  /** The innermost issue, unless the server is who refuses. */
  readonly last: SchemaIssue.Issue | undefined
  readonly filter: SchemaIssue.Filter | undefined
  readonly held: unknown
  readonly kind: Kind | undefined
  readonly isSecret: boolean | undefined
}

export interface Words {
  readonly read: (facts: Facts) => Said | undefined
  readonly texts: Texts
}

export const say = (key: ValidationKey, params?: Params): Said => params === undefined ? { key } : { key, params }

/** What the check saw: a schema can trim a text first. One asked without `reportInput` doesn't say it. */
export const seenIn = ({ filter, held }: Facts): unknown => filter?.input ?? held

export const lengthIn = (facts: Facts) => {
  const meta = get(facts.filter, "filter.annotations.representation")
  if (!String(get(meta, "id")).endsWith("Length")) return undefined
  const of = (name: string) => Number(get(meta, `payload.${name}Length`) ?? get(meta, `payload.${name}imum`))
  const seen = seenIn(facts)
  const count = Predicate.isString(seen) || Array.isArray(seen) ? seen.length : 0
  const least = of("min")
  return { count, isLow: count < least, least, most: of("max") }
}
