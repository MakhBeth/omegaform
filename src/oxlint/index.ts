import { annotateAfterCheck } from "./rules/annotate-after-check.ts"
import { branchInputInMatch } from "./rules/branch-input-in-match.ts"
import { errorsBeforeButtons } from "./rules/errors-before-buttons.ts"
import { noBlurValidationEverywhere } from "./rules/no-blur-validation-everywhere.ts"
import { noDisabledSubmit } from "./rules/no-disabled-submit.ts"
import { noMakeInView } from "./rules/no-make-in-view.ts"
import { noPlaceholder } from "./rules/no-placeholder.ts"
import { ownedAttrs } from "./rules/owned-attrs.ts"
import { requireAddWithRows } from "./rules/require-add-with-rows.ts"
import { requireErrorsOnLargeForm } from "./rules/require-errors-on-large-form.ts"
import { requireRootPart } from "./rules/require-root-part.ts"
import { requireStatusWithRows } from "./rules/require-status-with-rows.ts"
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
    "annotate-after-check": annotateAfterCheck,
    "branch-input-in-match": branchInputInMatch,
    "errors-before-buttons": errorsBeforeButtons,
    "no-blur-validation-everywhere": noBlurValidationEverywhere,
    "no-disabled-submit": noDisabledSubmit,
    "no-make-in-view": noMakeInView,
    "no-placeholder": noPlaceholder,
    "owned-attrs": ownedAttrs,
    "require-add-with-rows": requireAddWithRows,
    "require-errors-on-large-form": requireErrorsOnLargeForm,
    "require-root-part": requireRootPart,
    "require-status-with-rows": requireStatusWithRows,
    "require-status-with-save": requireStatusWithSave
  }
}

export default plugin
