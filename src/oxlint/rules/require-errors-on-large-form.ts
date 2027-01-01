import type { Rule } from "@oxlint/plugins"
import { property } from "../ast.ts"
import { type Drawing, formVisitor } from "../form.ts"

export const requireErrorsOnLargeForm: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      missing: "With this many fields an error can be off screen. Add `{{errors}}` right before `submit`."
    }
  },
  create: ({ report }) =>
    formVisitor(({ call, drawn, hasUnseenHelper, names, part }) => {
      if (hasUnseenHelper || part("submit").length === 0 || drawn("Errors").length > 0) return
      if (drawn("Input").length + drawn("Field").length > 2 || drawn("AutoGen").some(drawsEverything)) {
        report({ node: call.callee, messageId: "missing", data: { errors: names.errors } })
      }
    })
}

const drawsEverything = ({ options }: Drawing): boolean =>
  options.every((given) =>
    given.type === "ObjectExpression"
    && given.properties.every(({ type }) => type === "Property")
    && property(given, "pick") === undefined
  )
