import type { Rule } from "@oxlint/plugins"
import { formVisitor } from "../form.ts"

export const errorsBeforeButtons: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      misplaced:
        "People look for what went wrong right before the button. Put `Errors(h)` after the last field and before `submit`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ drawn, isKept, part }) => {
      const [errors, ...otherErrors] = drawn("Errors")
      const [submit, ...otherSubmits] = part("submit")
      if (errors === undefined || submit === undefined || otherErrors.length + otherSubmits.length > 0) return
      if (isKept(errors) || isKept(submit)) return
      const fieldAfter = [...drawn("Input"), ...drawn("AutoGen")]
        .some((field) => !isKept(field) && field.range[0] > errors.range[0])
      if (fieldAfter || errors.range[0] > submit.range[0]) report({ node: errors, messageId: "misplaced" })
    })
}
