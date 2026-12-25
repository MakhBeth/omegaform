import type { Rule } from "@oxlint/plugins"
import { formVisitor } from "../form.ts"

export const requireRootPart: Rule = {
  meta: {
    type: "problem",
    messages: {
      missing: "Without `root` nothing submits this form. Wrap the fields: `root(h.form).children(…)`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, hasUnseenHelper, part }) => {
      if (!hasUnseenHelper && part("root").length === 0) report({ node: call.callee, messageId: "missing" })
    })
}
