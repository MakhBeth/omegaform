import type { ESTree, Rule } from "@oxlint/plugins"
import { property } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const requireErrorsOnLargeForm: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      missing: "With this many fields an error can be off screen. Add `Errors(h)` right before `submit`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, drawn, hasUnseenHelper, part }) => {
      if (hasUnseenHelper || part("submit").length === 0 || drawn("Errors").length > 0) return
      if (drawn("Input").length > 2 || drawn("AutoGen").some(drawsEverything)) {
        report({ node: call.callee, messageId: "missing" })
      }
    })
}

const drawsEverything = ({ arguments: [, options] }: ESTree.CallExpression): boolean =>
  options === undefined || (
    options.type === "ObjectExpression"
    && options.properties.every(({ type }) => type === "Property")
    && property(options, "pick") === undefined
  )
