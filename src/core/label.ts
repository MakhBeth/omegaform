import type { Node } from "./meta.ts"
import { isIndex, segments } from "./path.ts"
import type { Trans } from "./validate.ts"

/** `firstName` becomes `First Name`. */
const readable = (name: string): string =>
  name.replace(/([A-Z])/g, " $1").replace(/^./, (first) => first.toUpperCase()).trim()

/**
 * The label of the field at `path`: the one given, a translation in the form's namespace, a general
 * translation, the schema's `title`, or the last name in the path made readable. Translation keys leave
 * out row indices, so every row of an array shares one.
 */
export const fieldLabel = (options: {
  readonly path: string
  /** From `lookup(root, path, draft)`, so already on the branch the draft is on. */
  readonly node: Node | undefined
  readonly label?: string
  readonly trans?: Trans
  readonly i18nNamespace?: string
}): string => {
  const { i18nNamespace, label, node, trans } = options
  if (label !== undefined) return label
  const names = segments(options.path).filter((segment) => !isIndex(segment))
  const key = names.join(".")
  return (i18nNamespace === undefined ? undefined : trans?.(`${i18nNamespace}.fields.${key}`))
    ?? trans?.(`general.fields.${key}`)
    ?? node?.title
    ?? readable(names.at(-1) ?? "")
}
