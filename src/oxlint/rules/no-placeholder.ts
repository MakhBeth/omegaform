import type { Rule } from "@oxlint/plugins"
import { isUndefined } from "../ast.ts"
import { attributeOf } from "../form.ts"

export const noPlaceholder: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      placeholder: "A placeholder goes away as soon as people type. Use `hint`, which stays: `{ hint: \"…\" }`."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      const value = attributeOf(call, "placeholder")
      if (value !== undefined && !isUndefined(value)) report({ node: value, messageId: "placeholder" })
    }
  })
}
