import type { Rule } from "@oxlint/plugins"
import { isUndefined, property } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const requireStatusWithSave: Rule = {
  meta: {
    type: "problem",
    messages: {
      missing: "Without `Status` screen readers don't hear that the form is saving. Add `Status(h)` after `submit`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, drawn, hasUnseenHelper, made }) => {
      const save = property(made?.arguments[2], "save")
      if (save === undefined || isUndefined(save)) return
      if (!hasUnseenHelper && drawn("Status").length === 0) report({ node: call.callee, messageId: "missing" })
    })
}
