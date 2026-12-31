import { Schema } from "effect"
import type { FieldError } from "../core/check.ts"
import { fieldLabel } from "../core/label.ts"
import { lookup, type Node } from "../core/meta.ts"
import { get, segments } from "../core/path.ts"
import { type FormState, rowNumbers } from "../core/state.ts"
import type { Trans, TransInput } from "../core/trans.ts"
import type { Classes } from "../form/classes.ts"
import type { Attrs, Wrapper } from "./renderer.ts"

export interface Texts {
  readonly trans?: TransInput | undefined
  readonly i18nNamespace?: string | undefined
}

/** The last row taken out, until the next change. `path` has its key, so no two are the same. */
export interface Removed {
  readonly path: string
  readonly row: number
  readonly left: number
}

/** The row numbers the summary adds to a given `label`. `"outer"` when the label holds the innermost one. */
export const RowsToAdd = Schema.Literals(["all", "outer", "none"])
export type RowsToAdd = typeof RowsToAdd.Type

export interface Shared {
  readonly state: FormState
  readonly errors: ReadonlyArray<FieldError>
  /** `errors` by path: each field reads its own without going through every other one. */
  readonly messages: ReadonlyMap<string, ReadonlyArray<string>>
  /** `false` also while a field left out has no value, which the schema may accept. */
  readonly isValid: boolean | undefined
  readonly saving: boolean
  /** Drawn again after the browser posted it. */
  readonly isPosted: boolean
  readonly removed: Removed | undefined
  readonly trans: Trans | undefined
  readonly fields: ReadonlyArray<{
    readonly path: string
    readonly label: string | undefined
    readonly rowsToAdd: RowsToAdd
    readonly id: string
  }>
  /** The start of the ids of `add`: the id of the summary, when there is one. */
  readonly summary: string | undefined
  /** How often the form started again. */
  readonly start: number
  /** The `labelMap` of every `AutoGen`, by name. */
  readonly labels: Readonly<Record<string, string | undefined>>
  /** Whether every `AutoGen` of the form leaves a name out. `false` without any. */
  readonly isOut: (name: string, node: Node) => boolean
  readonly readField: ReadField
  readonly look: Look
}

/** How the fields of a form look. */
export interface Look {
  readonly wrapper: Wrapper
  readonly classes: Classes
}

export interface FieldView {
  readonly node: Node | undefined
  readonly value: unknown
  readonly label: string
  readonly required: boolean
  /** The rows around it, as `rowNumbers` writes them. Only the summary asks. */
  readonly row: () => string
  readonly errors: ReadonlyArray<string>
}

export interface FieldOverrides {
  readonly label?: string | undefined
  readonly required?: boolean | undefined
}

export const messagesByPath = (errors: ReadonlyArray<FieldError>): ReadonlyMap<string, ReadonlyArray<string>> =>
  new Map(
    Array.from(Map.groupBy(errors, ({ path }) => path), ([path, found]) => [path, found.map(({ message }) => message)])
  )

export type ReadField = (form: Shared, path: string, overrides?: FieldOverrides) => FieldView

export const fieldReaderFor = (root: Node, { i18nNamespace }: Pick<Texts, "i18nNamespace">): ReadField =>
  (form, path, overrides) => {
    const { draft } = form.state
    const node = lookup(root, path, draft)
    return {
      node,
      value: get(draft, path),
      label: fieldLabel({ path, node, label: overrides?.label, trans: form.trans, i18nNamespace }),
      row: () => rowNumbers(root, draft, path),
      required: overrides?.required ?? node?.required === true,
      errors: form.messages.get(path) ?? []
    }
  }

/** Saving sets `disabled` in `attrs` too. */
export const isLocked = (attrs: Attrs): boolean => attrs.disabled !== undefined || attrs.readonly !== undefined

const joinIds = (...ids: ReadonlyArray<string | false | undefined>): string | undefined =>
  ids.filter(Boolean).join(" ") || undefined

// `required` makes some screen readers call an empty field invalid before any submit.
export const controlAttrs = (
  { hint, invalid, required, tip }: {
    readonly invalid: boolean
    readonly required: boolean
    readonly hint: boolean
    readonly tip: boolean
  },
  ids: { readonly id: string; readonly errorId: string; readonly hintId: string; readonly tipId: string },
  path: string
): Attrs => ({
  id: ids.id,
  name: path,
  "aria-required": required ? "true" : undefined,
  "aria-invalid": invalid ? "true" : undefined,
  "aria-describedby": joinIds(hint && ids.hintId, invalid && ids.errorId, tip && ids.tipId)
})

/** For a text that isn't prose. */
export const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }

const reserved = new Set(["id", "name", "value"])

/** `own` with the `attrs` of an `Input` over it, except the ones that would cut the control off its field. */
export const withAttrs = (own: Attrs, attrs: Attrs): Attrs => {
  // HTML ignores the case of a name, so `ID` would replace `id`.
  const extra: Attrs = Object.fromEntries(
    Object.entries(attrs)
      .map(([name, value]) => [name.toLowerCase(), value] as const)
      .filter(([name]) => !reserved.has(name))
  )
  return { ...own, ...extra, "aria-describedby": joinIds(own["aria-describedby"], extra["aria-describedby"]) }
}

export const guides = (path: string, validateOnBlur: boolean | undefined): boolean =>
  validateOnBlur === true || segments(path).at(-1) === "_tag"
