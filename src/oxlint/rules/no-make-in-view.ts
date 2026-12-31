import type { ESTree, Rule } from "@oxlint/plugins"
import { Predicate } from "effect"
import { ancestors, calledName, callsIn, chainStart, effectImports, isFunction, type Node, property } from "../ast.ts"
import { partAt } from "../modules.ts"

export const noMakeInView: Rule = {
  meta: {
    type: "problem",
    messages: {
      inView:
        "`make` in a view creates a new form at every render, and what people wrote is lost. Move it to the top level of the module.",
      changed:
        "`{{name}}` in a view creates a new form at every render, and what people wrote is lost. Give it to the form where that is made, at the top level of the module."
    }
  },
  create: ({ report, sourceCode }) => ({
    CallExpression: (call) => {
      const [name, schema] = call.arguments
      const part = partAt(call.callee)
      if (part !== undefined && part.module !== "Form") return
      // `SupplierForm.pipe(Form.withIds(…))`, and not the `Form.make(…).pipe(…)` that is reported below.
      if (part?.name.startsWith("with") === true && !madeIn(call) && ancestors(call).some(isView)) {
        report({ node: call.callee, messageId: "changed", data: { name: sourceCode.getText(call.callee) } })
      }
      if (calledName(call) !== "make" || name === undefined || !isText(name)) return
      if (schema === undefined || isText(schema) || !ancestors(call).some(isView)) return
      const start = chainStart(call)
      if (start.type === "Identifier" && effectImports(call).includes(start.name)) return
      report({ node: call.callee, messageId: "inView" })
    }
  })
}

/** Whether the form it changes is made in the same expression. */
const madeIn = (call: ESTree.CallExpression): boolean =>
  [call, ...ancestors(call).filter(({ type }) => type === "CallExpression").slice(0, 1)].some((around) =>
    callsIn(around).some((inner) => {
      const part = partAt(inner.callee)
      return part?.module === "Form" && part.name === "make"
    })
  )

const isText = (node: Node): boolean =>
  node.type === "TemplateLiteral" || (node.type === "Literal" && Predicate.isString(node.value))

const isView = (node: Node): boolean => {
  if (!isFunction(node)) return false
  const [first] = node.params
  return (first?.type === "Identifier" && first.name === "h")
    || (node.parent.type === "Property" && property(node.parent.parent, "view") === node)
}
