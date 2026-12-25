import type { Rule } from "@oxlint/plugins"
import type { Node } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const errorsBeforeButtons: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      misplaced:
        "People can miss errors after the button, or between two fields. Put `Errors(h)` right before `submit`, or before the first field."
    }
  },
  create: ({ report }) =>
    formVisitor(({ drawn, isKept, part }) => {
      const [errors, ...otherErrors] = drawn("Errors")
      const [submit, ...otherSubmits] = part("submit")
      if (errors === undefined || submit === undefined || otherErrors.length + otherSubmits.length > 0) return
      if (isKept(errors) || isKept(submit)) return
      const isBefore = (field: Node) => field.range[0] < errors.range[0]
      const fields = [...drawn("Input"), ...drawn("AutoGen")].filter((field) => !isKept(field))
      const isBetweenFields = fields.some(isBefore) && !fields.every(isBefore)
      if (isBetweenFields || isBefore(submit)) report({ node: errors, messageId: "misplaced" })
    })
}
