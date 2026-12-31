/** What an input adds to the texts of a form: it reads the issues only its values have, and says them in English. */
import { Predicate, type SchemaIssue } from "effect"
import { get } from "../path.ts"
import type { Messages as Texts, Params, ValidationKey } from "../trans.ts"
import type { Kind } from "./read.ts"

export type Said =
  | { readonly key: ValidationKey; readonly params?: Params }
  | { readonly message: string; readonly key?: string; readonly params?: Params }

/** Everything known about what is wrong at a path. */
export interface Facts {
  /** The innermost issue, unless the server is who refuses. */
  readonly last: SchemaIssue.Issue | undefined
  /** The outermost check that failed. */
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

/** How long a text or a list is, against what the schema asks of it. */
export const lengthIn = ({ filter, held }: Facts) => {
  const meta = get(filter?.filter.annotations, "representation")
  if (!String(get(meta, "id")).endsWith("Length")) return undefined
  const of = (name: string) => Number(get(meta, `payload.${name}Length`) ?? get(meta, `payload.${name}imum`))
  const count = Predicate.isString(held) || Array.isArray(held) ? held.length : 0
  const [least, most] = [of("min"), of("max")]
  return { count, isLow: count < least, least, most }
}
