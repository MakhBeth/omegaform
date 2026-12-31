import type { Rule } from "@oxlint/plugins"
import type { Node } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const errorsBeforeButtons: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      misplaced:
        "People can miss errors after the button, or between two fields. Put `{{errors}}` right before `submit`, or before the first field."
    }
  },
  create: ({ report }) =>
    formVisitor(({ drawn, isKept, names, part }) => {
      const [errors, ...otherErrors] = drawn("Errors")
      const [submit, ...otherSubmits] = part("submit")
      if (errors === undefined || submit === undefined || otherErrors.length + otherSubmits.length > 0) return
      if (isKept(errors.call) || isKept(submit)) return
      const isBefore = (field: Node) => field.range[0] < errors.call.range[0]
      const fields = [...drawn("Input"), ...drawn("Field"), ...drawn("AutoGen")]
        .flatMap(({ call }) => isKept(call) ? [] : [call])
      const isBetweenFields = fields.some(isBefore) && !fields.every(isBefore)
      if (!isBetweenFields && !isBefore(submit)) return
      report({ node: errors.call, messageId: "misplaced", data: { errors: names.errors } })
    })
}
