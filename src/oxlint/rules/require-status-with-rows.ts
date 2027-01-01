import type { Rule } from "@oxlint/plugins"
import { callsOf, taken } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const requireStatusWithRows: Rule = {
  meta: {
    type: "problem",
    messages: {
      missing: "Without `Status` screen readers don't hear that the row is gone. Add `{{status}}` after `submit`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ drawn, hasUnseenHelper, names, rows }) => {
      const [remove] = rows.flatMap((row) => callsOf(taken(row.params[0], row), "remove"))
      if (remove === undefined || hasUnseenHelper || drawn("Status").length > 0) return
      report({ node: remove.callee, messageId: "missing", data: { status: names.status } })
    })
}
