import type { Rule } from "@oxlint/plugins"
import { haveSameItems, memberKey, rowsIn } from "../ast.ts"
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
      const isSame = ({ path }: List, { path: other }: List) =>
        path !== undefined && other !== undefined
        && sourceCode.getText(path) === sourceCode.getText(other)
        && haveSameItems(rowsIn(path), rowsIn(other))
      const complete = lists.filter(({ isGivenWhole, uses }) => isGivenWhole || uses("add").length > 0)
      if (hasUnseenHelper) return
      lists
        .filter((list) => list.uses("rows").some((rows) => memberKey(rows) !== "length"))
        .filter((list) => !complete.some((other) => isSame(list, other)))
        .forEach(({ call, name }) =>
          report({ node: call, messageId: "missing", data: { list: name ?? sourceCode.getText(call) } })
        )
    })
}
