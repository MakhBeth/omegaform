import { Predicate } from "effect"
import { fieldLabel } from "../core/label.ts"
import { lookup, type Node } from "../core/meta.ts"
import { get, segments } from "../core/path.ts"
import type { FormState } from "../core/state.ts"
import type { Trans, TransInput } from "../core/trans.ts"
import type { FieldError } from "../core/validate.ts"

export interface Texts {
  readonly trans?: TransInput | undefined
  readonly i18nNamespace?: string | undefined
}

export interface Shared {
  readonly state: FormState
  readonly errors: ReadonlyArray<FieldError>
  /** `errors` by path: each field reads its own without going through every other one. */
  readonly messages: ReadonlyMap<string, ReadonlyArray<string>>
  readonly saving: boolean
  readonly trans: Trans | undefined
  readonly fields: ReadonlyArray<{ readonly path: string; readonly label: string | undefined; readonly id: string }>
}

export interface FieldView {
  readonly value: string
  readonly label: string
  readonly required: boolean
  readonly errors: ReadonlyArray<string>
}

export interface FieldOverrides {
  readonly label?: string | undefined
  readonly required?: boolean | undefined
}

export const messagesByPath = (errors: ReadonlyArray<FieldError>): ReadonlyMap<string, ReadonlyArray<string>> => {
  const messages = new Map<string, Array<string>>()
  for (const { message, path } of errors) {
    const at = messages.get(path)
    if (at === undefined) messages.set(path, [message])
    else at.push(message)
  }
  return messages
}

export type ReadField = (form: Shared, path: string, overrides?: FieldOverrides) => FieldView

export const fieldReaderFor = (root: Node, { i18nNamespace }: Pick<Texts, "i18nNamespace">): ReadField =>
  (form, path, overrides) => {
    const { draft } = form.state
    const node = lookup(root, path, draft)
    const value = get(draft, path)
    return {
      value: Predicate.isString(value) ? value : "",
      label: fieldLabel({ path, node, label: overrides?.label, trans: form.trans, i18nNamespace }),
      required: overrides?.required ?? node?.required === true,
      errors: form.messages.get(path) ?? []
    }
  }

// `required` makes some screen readers call an empty field invalid before any submit.
export const controlAttrs = (
  { invalid, required }: { readonly invalid: boolean; readonly required: boolean },
  ids: { readonly id: string; readonly errorId: string },
  path: string
) => ({
  id: ids.id,
  name: path,
  type: "text",
  "aria-required": required ? "true" : undefined,
  "aria-invalid": invalid ? "true" : undefined,
  "aria-describedby": invalid ? ids.errorId : undefined
} as const)

export const guides = (path: string, validateOnBlur: boolean | undefined): boolean =>
  validateOnBlur === true || segments(path).at(-1) === "_tag"
