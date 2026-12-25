import type { Rule } from "@oxlint/plugins"
import { inBackticks, namesUsed, parameterReads, wrapperIn } from "../uses.ts"

const pieces = [
  "label",
  "labelId",
  "id",
  "optional",
  "hint",
  "hintId",
  "error",
  "errorId",
  "tip",
  "tipId"
]

export const wrapperComplete: Rule = {
  meta: {
    type: "problem",
    messages: {
      incomplete: "This wrapper never uses {{missing}}, so people miss that part of the field."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      const wrapper = wrapperIn(call)
      const used = wrapper && namesUsed(wrapper, 1)
      if (wrapper === undefined || used === undefined) return
      const missing = [
        ...inBackticks(pieces.filter((piece) => !used.has(piece))),
        ...parameterReads(wrapper, 2).length === 0 ? ["the control"] : []
      ]
      if (missing.length > 0) report({ node: wrapper, messageId: "incomplete", data: { missing: missing.join(", ") } })
    }
  })
}
