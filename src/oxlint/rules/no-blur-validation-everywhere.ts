import type { Rule } from "@oxlint/plugins"
import { type Drawing, formVisitor, optionOf } from "../form.ts"

export const noBlurValidationEverywhere: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      everywhere:
        "Errors on every field interrupt people while they fill in the form. Keep `validateOnBlur` only on fields that change something else on the page."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, drawn }) => {
      const inputs = drawn("Input")
      if (inputs.length < 2 || !inputs.every(validatesOnBlur)) return
      report({ node: call.callee, messageId: "everywhere" })
    })
}

const validatesOnBlur = (input: Drawing): boolean => {
  const value = optionOf(input, "validateOnBlur")
  return value?.type === "Literal" && value.value === true
}
