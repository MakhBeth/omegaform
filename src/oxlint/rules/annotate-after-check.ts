import type { Rule } from "@oxlint/plugins"
import { calledName, chainAfter, property } from "../ast.ts"

export const annotateAfterCheck: Rule = {
  meta: {
    type: "problem",
    messages: {
      lost:
        "An annotation before `.check` is lost, and OmegaForm doesn't see this `{{key}}`. Move `.annotate` after the last `.check`."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      if (calledName(call) !== "annotate") return
      const key = ["title", "format"].find((name) => property(call.arguments[0], name) !== undefined)
      if (key === undefined || !chainAfter(call).some((next) => calledName(next) === "check")) return
      report({ node: call, messageId: "lost", data: { key } })
    }
  })
}
