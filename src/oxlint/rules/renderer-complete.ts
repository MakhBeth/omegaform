import type { Rule } from "@oxlint/plugins"
import { isFunction } from "../ast.ts"
import { isRenderer } from "../modules.ts"
import { inBackticks, namesUsed } from "../uses.ts"

const drawnByWrap = ["label", "id", "hintId", "errorId", "tipId"]

export const rendererComplete: Rule = {
  meta: {
    type: "problem",
    messages: {
      incomplete:
        "This renderer never uses {{missing}}. Use `f.wrap(f.control(…))`, or draw the label, hint, error and tip with their ids."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      const [render] = call.arguments
      const used = isFunction(render) && isRenderer(call) ? namesUsed(render, 1) : undefined
      if (render === undefined || used === undefined) return
      const missing = [
        ...used.has("control") || used.has("attrs") ? [] : ["control"],
        ...used.has("wrap") ? [] : drawnByWrap.filter((name) => !used.has(name))
      ]
      if (missing.length > 0) {
        report({ node: render, messageId: "incomplete", data: { missing: inBackticks(missing).join(", ") } })
      }
    }
  })
}
