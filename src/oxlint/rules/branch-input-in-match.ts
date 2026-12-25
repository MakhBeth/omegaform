import type { ESTree, Rule } from "@oxlint/plugins"
import { Array as Arr, Predicate } from "effect"
import { ancestors, calledName, calledOn, descendants, isFunction, isRead, localNames, type Node } from "../ast.ts"
import { formVisitor } from "../form.ts"

export const branchInputInMatch: Rule = {
  meta: {
    type: "problem",
    messages: {
      outside:
        "`{{path}}` and `{{other}}` belong to different branches. Draw each one only on its own branch, inside `Match.tag`."
    }
  },
  create: ({ report, sourceCode }) => {
    const pathOf = (call: ESTree.CallExpression): ReadonlyArray<Path> => {
      const [, path] = call.arguments
      if (path?.type === "Literal" && Predicate.isString(path.value)) return [{ call, text: path.value, rows: [] }]
      if (path?.type !== "TemplateLiteral") return []
      const rows = path.expressions.flatMap(rowsIn)
      if (rows.includes(undefined)) return []
      return [{ call, text: sourceCode.getText(path).slice(1, -1), rows }]
    }

    return formVisitor(({ drawn, isKept, view }) => {
      const paths = drawn("Input").filter((input) => !isKept(input)).flatMap(pathOf)
      paths.filter(({ call }) => !isOnBranch(call, view)).forEach((path) => {
        const other = paths.find((candidate) => isUnder(candidate, path) || isUnder(path, candidate))
        if (other === undefined) return
        report({ node: path.call, messageId: "outside", data: { path: path.text, other: other.text } })
      })
    })
  }
}

interface Path {
  readonly call: ESTree.CallExpression
  readonly text: string
  /** The functions whose parameters the path names: two rows called `row` may be of two lists. */
  readonly rows: ReadonlyArray<Node | undefined>
}

const rowsIn = (expression: Node): ReadonlyArray<Node | undefined> =>
  descendants(expression).flatMap((node) =>
    node.type === "Identifier" && isRead(node)
      ? [ancestors(node).find((around) => isFunction(around) && around.params.flatMap(localNames).includes(node.name))]
      : []
  )

const isUnder = (path: Path, container: Path): boolean =>
  path.text.startsWith(`${container.text}.`)
  && path.rows.length === container.rows.length
  && Arr.zip(path.rows, container.rows).every(([row, other]) => row === other)

const isOnBranch = (call: Node, view: Node): boolean =>
  ancestors(call, view).some((around) => {
    if (around.type === "CallExpression") return calledOn(around) === "Match" || calledName(around) === "match"
    if (around.type === "LogicalExpression") return around.operator === "&&"
    if (around.type === "BlockStatement") return around.body.some((statement) => leavesBefore(statement, call))
    return ["ConditionalExpression", "IfStatement", "SwitchStatement"].includes(around.type)
  })

/** `if (home) return …` above: what follows is on the other branch. */
const leavesBefore = (statement: Node, call: Node): boolean =>
  (statement.type === "IfStatement" || statement.type === "SwitchStatement")
  && statement.range[1] <= call.range[0]
  && descendants(statement).some(({ type }) => type === "ReturnStatement")
