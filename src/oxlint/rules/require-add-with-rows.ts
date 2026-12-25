import type { Rule } from "@oxlint/plugins"
import { memberKey } from "../ast.ts"
import { formVisitor, type List } from "../form.ts"

export const requireAddWithRows: Rule = {
  meta: {
    type: "suggestion",
    messages: {
      missing:
        "This list has no `add` button. OmegaForm moves the focus there when the last row goes, and can use it to show people a list with an error. Draw `{{list}}.add(h.button)`, or disable this rule if the list has a fixed length."
    }
  },
  create: ({ report, sourceCode }) =>
    formVisitor(({ hasUnseenHelper, lists }) => {
      const pathOf = ({ call }: List) => call.arguments.map((argument) => sourceCode.getText(argument)).join()
      const complete = lists
        .filter(({ isGivenWhole, uses }) => isGivenWhole || uses("add").length > 0)
        .map(pathOf)
      if (hasUnseenHelper) return
      lists
        .filter((list) => list.uses("rows").some((rows) => memberKey(rows) !== "length") && !complete.includes(pathOf(list)))
        .forEach(({ call, name }) =>
          report({ node: call, messageId: "missing", data: { list: name ?? sourceCode.getText(call) } })
        )
    })
}
