import type { Rule } from "@oxlint/plugins"
import { ancestors, isInside, localNames, memberKey, type Node } from "../ast.ts"
import { parameterReads, wrapperIn } from "../uses.ts"

export const noControlInParagraph: Rule = {
  meta: {
    type: "problem",
    messages: {
      paragraph:
        "OmegaForm hands over the control in a `div`, which can't be in a paragraph: on pages rendered by the server the browser closes the paragraph early. Use `h.div`."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      const wrapper = wrapperIn(call)
      const [first] = wrapper?.params ?? []
      if (wrapper === undefined || first === undefined) return
      const isInParagraph = (control: Node) =>
        ancestors(control, wrapper).some((around) =>
          around.type === "CallExpression"
          && around.arguments.some((argument) => isInside(control, argument))
          && isParagraph(around.callee, localNames(first))
        )
      parameterReads(wrapper, 2)
        .filter(isInParagraph)
        .forEach((node) => report({ node, messageId: "paragraph" }))
    }
  })
}

/** `h.p`, and what its chain gives: `h.p.class("x").children`. */
const isParagraph = (node: Node, h: ReadonlyArray<string>): boolean => {
  if (node.type === "CallExpression") return isParagraph(node.callee, h)
  if (node.type !== "MemberExpression") return false
  const { object } = node
  return object.type === "Identifier" ? h.includes(object.name) && memberKey(object) === "p" : isParagraph(object, h)
}
