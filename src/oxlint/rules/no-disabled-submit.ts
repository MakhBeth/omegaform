import type { ESTree, Rule } from "@oxlint/plugins"
import { calledName, chainAfter, chainBefore, property } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const noDisabledSubmit: Rule = {
  meta: {
    type: "problem",
    messages: {
      disabled:
        "A disabled button can't say what is missing, and it loses the focus. Remove `disabled`: OmegaForm ignores further presses while it saves."
    }
  },
  create: ({ report }) =>
    formVisitor(({ part }) =>
      part("submit")
        .flatMap((submit) => [...chainBefore(submit.arguments[0]), ...chainAfter(submit)])
        .filter(disables)
        .forEach((node) => report({ node, messageId: "disabled" }))
    )
}

const disables = (call: ESTree.CallExpression): boolean => {
  const [first] = call.arguments
  const name = calledName(call)
  return name === "disabled"
    || (name === "attr" && first?.type === "Literal" && first.value === "disabled")
    || (name === "attrs" && property(first, "disabled") !== undefined)
}
