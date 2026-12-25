import { errorsBeforeButtons } from "./rules/errors-before-buttons.ts"
import { noDisabledSubmit } from "./rules/no-disabled-submit.ts"
import { noMakeInView } from "./rules/no-make-in-view.ts"
import { requireErrorsOnLargeForm } from "./rules/require-errors-on-large-form.ts"
import { requireRootPart } from "./rules/require-root-part.ts"
import { requireStatusWithSave } from "./rules/require-status-with-save.ts"

interface PublishedRule {
  readonly meta?: { readonly messages?: Readonly<Record<string, string>> }
}

interface PublishedPlugin {
  readonly meta: { readonly name: string }
  readonly rules: Readonly<Record<string, PublishedRule>>
}

// Annotated so that the published types don't name `@oxlint/plugins`.
const plugin: PublishedPlugin = {
  meta: { name: "omega-form" },
  rules: {
    "errors-before-buttons": errorsBeforeButtons,
    "no-disabled-submit": noDisabledSubmit,
    "no-make-in-view": noMakeInView,
    "require-errors-on-large-form": requireErrorsOnLargeForm,
    "require-root-part": requireRootPart,
    "require-status-with-save": requireStatusWithSave
  }
}

export default plugin
