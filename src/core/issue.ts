/** What is wrong at a path, in no language. Only types. */
import type { ErrorKey, Params, ValidationKey } from "./trans.ts"

/** A message about one path of the draft. The empty path is a general error, about no field in particular. */
export interface FieldError {
  readonly path: string
  readonly message: string
}

/** A language-independent validation issue, formatted on read so locale changes never stale errors or caches. */
export type ValidationIssue =
  | {
    readonly path: string
    readonly key: ValidationKey
    readonly params?: Params
    /** What to say instead when the list is drawn as rows: the schema can't tell rows from checkboxes. */
    readonly rows?: RowsText
  }
  | ({ readonly path: string } & WrittenText)

/** A message the schema writes itself. With a `key`, a translation takes its place. */
interface WrittenText {
  readonly message: string
  readonly key?: ErrorKey
  readonly params?: Params
}

interface RowsText {
  readonly key: "validation.rows.minLength" | "validation.rows.maxLength"
  readonly params: Params
}

/** An error of the server. With a `key`, `trans` can translate its message: `.errors.` keeps it apart from our own. */
export interface ServerError extends FieldError {
  readonly key?: ErrorKey
  readonly params?: Readonly<Record<string, string | number>>
}
