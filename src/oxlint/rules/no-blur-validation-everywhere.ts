import type { ESTree, Rule } from "@oxlint/plugins"
import { property } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const noBlurValidationEverywhere: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      everywhere:
        "Errors on every field interrupt people while they fill in the form. Keep `validateOnBlur` only on fields that change something else on the page."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, drawn, hasUnseenHelper }) => {
      const inputs = drawn("Input")
      if (inputs.length < 2 || hasUnseenHelper || drawn("AutoGen").length > 0) return
      if (inputs.every(validatesOnBlur)) report({ node: call.callee, messageId: "everywhere" })
    })
}

const validatesOnBlur = (input: ESTree.CallExpression): boolean => {
  const value = property(input.arguments[2], "validateOnBlur")
  return value?.type === "Literal" && value.value === true
}
