import { Predicate } from "effect"
import { fieldLabel } from "../core/label.ts"
import { isSecret, lookup, type Node } from "../core/meta.ts"
import { get, segments } from "../core/path.ts"
import type { FormState } from "../core/state.ts"
import type { FieldError, Trans } from "../core/validate.ts"

/** Where the texts of a form come from. */
export interface Texts {
  readonly trans?: Trans | undefined
  readonly i18nNamespace?: string | undefined
}

/** What a form shares with the components inside it. */
export interface Shared {
  readonly state: FormState
  /** The errors on show, from the schema and from the server. */
  readonly errors: ReadonlyArray<FieldError>
  readonly saving: boolean
  /** The inputs on the page. `label` is there only when the input was given one. */
  readonly fields: ReadonlyArray<{ readonly path: string; readonly label: string | undefined; readonly id: string }>
}

export interface FieldView {
  readonly value: string
  readonly label: string
  readonly required: boolean
  readonly errors: ReadonlyArray<string>
  readonly type: "text" | "password"
}

export interface FieldOverrides {
  readonly label?: string | undefined
  readonly required?: boolean | undefined
}

/** What a field shows, whoever draws it. */
export type ReadField = (form: Shared, path: string, overrides?: FieldOverrides) => FieldView

export const fieldReaderFor = (root: Node, { i18nNamespace, trans }: Texts): ReadField => (form, path, overrides) => {
  const { draft } = form.state
  const node = lookup(root, path, draft)
  const value = get(draft, path)
  return {
    value: Predicate.isString(value) ? value : "",
    label: fieldLabel({ path, node, label: overrides?.label, trans, i18nNamespace }),
    required: overrides?.required ?? node?.required === true,
    errors: form.errors.flatMap((error) => error.path === path ? [error.message] : []),
    type: isSecret(root, path, draft) ? "password" : "text"
  }
}

/**
 * The attributes of a text control. `aria-required` rather than `required`, which makes some screen readers
 * call an empty field invalid before any submit.
 */
export const controlAttrs = (
  { errors, required, type }: FieldView,
  ids: { readonly id: string; readonly errorId: string },
  path: string
) => ({
  id: ids.id,
  name: path,
  type,
  "aria-required": required ? "true" : undefined,
  "aria-invalid": errors.length > 0 ? "true" : undefined,
  "aria-describedby": errors.length > 0 ? ids.errorId : undefined
} as const)

/** Whether the field drives another part of the UI, so leaving it validates it. A tag always picks a branch. */
export const guides = (path: string, validateOnBlur: boolean | undefined): boolean =>
  validateOnBlur === true || segments(path).at(-1) === "_tag"
