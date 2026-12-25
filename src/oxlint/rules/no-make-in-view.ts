import type { Rule } from "@oxlint/plugins"
import { Predicate } from "effect"
import { ancestors, calledName, chainStart, effectImports, isFunction, type Node, property } from "../ast.ts"

export const noMakeInView: Rule = {
  meta: {
    type: "problem",
    messages: {
      inView:
        "`make` in a view creates a new form at every render, and what people wrote is lost. Move it to the top level of the module."
    }
  },
  create: ({ report }) => ({
    CallExpression: (call) => {
      const [name, schema] = call.arguments
      if (calledName(call) !== "make" || name === undefined || !isText(name)) return
      if (schema === undefined || isText(schema) || !ancestors(call).some(isView)) return
      const start = chainStart(call)
      if (start.type === "Identifier" && effectImports(call).includes(start.name)) return
      report({ node: call.callee, messageId: "inView" })
    }
  })
}

const isText = (node: Node): boolean =>
  node.type === "TemplateLiteral" || (node.type === "Literal" && Predicate.isString(node.value))

const isView = (node: Node): boolean => {
  if (!isFunction(node)) return false
  const [first] = node.params
  return (first?.type === "Identifier" && first.name === "h")
    || (node.parent.type === "Property" && property(node.parent.parent, "view") === node)
}
