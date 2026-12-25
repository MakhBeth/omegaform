import type { ESTree } from "@oxlint/plugins"
import { Predicate } from "effect"
import {
  ancestors,
  blockOf,
  calledName,
  calledOn,
  callsIn,
  callsOf,
  declarationSeen,
  effectImports,
  givenWhole,
  type InlineFunction,
  isFunction,
  isInside,
  isInVariable,
  localNames,
  memberKey,
  type Node,
  programOf,
  property,
  reads,
  taken,
  uses
} from "./ast.ts"

type Component = "Form" | "Input" | "AutoGen" | "Errors" | "Status"

/** What `array(…)` gives. */
export interface List {
  readonly call: ESTree.CallExpression
  /** The variable that holds it. */
  readonly name: string | undefined
  readonly uses: (key: "rows" | "add") => ReadonlyArray<Node>
  readonly isGivenWhole: boolean
}

export interface DrawnForm {
  readonly call: ESTree.CallExpression
  readonly view: InlineFunction
  /** Calls of a component of this form, in source order, without the ones inside the view of another form. */
  readonly drawn: (component: Component) => ReadonlyArray<ESTree.CallExpression>
  /** Calls of a part of the view, in source order. */
  readonly part: (name: "root" | "submit" | "array") => ReadonlyArray<ESTree.CallExpression>
  readonly lists: ReadonlyArray<List>
  /** The inline functions given to a method of `rows`, such as `people.rows.map`. */
  readonly rows: ReadonlyArray<InlineFunction>
  /** Kept in a variable: the code doesn't say where it is drawn. */
  readonly isKept: (node: Node) => boolean
  /** The `make` of this form, when it is in this file. */
  readonly made: ESTree.CallExpression | undefined
  /** A helper gets `h` or all the parts: it may draw anything. */
  readonly hasUnseenHelper: boolean
}

interface Drawn {
  readonly component: string
  /** The form: its name, or the pattern that takes its components. */
  readonly source: string | Node
}

const destructured = (call: ESTree.CallExpression, local: string): Drawn | undefined => {
  const declarator = declarationSeen(call, ({ id }) => id.type === "ObjectPattern" && localNames(id).includes(local))
  const init = declarator?.init
  if (declarator === undefined || (init?.type !== "Identifier" && init?.type !== "CallExpression")) return undefined
  const component = taken(declarator.id, declarator).named.find((name) => name.local === local)?.key
  const source = init.type === "Identifier" ? init.name : declarator.id
  return component === undefined || isFromEffect(call, source) ? undefined : { component, source }
}

const isFromEffect = (node: Node, source: string | Node): boolean =>
  Predicate.isString(source) && effectImports(node).includes(source)

const drawnBy = (call: ESTree.CallExpression): Drawn | undefined => {
  if (call.callee.type === "Identifier") return destructured(call, call.callee.name)
  const component = calledName(call)
  const source = calledOn(call)
  return component === undefined || source === undefined || isFromEffect(call, source)
    ? undefined
    : { component, source }
}

const viewOf = (call: ESTree.CallExpression): InlineFunction | undefined => {
  const view = property(call.arguments[1], "view")
  return isFunction(view) && drawnBy(call)?.component === "Form" ? view : undefined
}

const madeBy = (call: ESTree.CallExpression, source: string | Node | undefined): ESTree.CallExpression | undefined => {
  const init = declarationSeen(call, ({ id }) => id === source || nameOf(id) === source)?.init
  return init?.type === "CallExpression" && calledName(init) === "make" ? init : undefined
}

/** Follows `const rows = people.rows`. */
const readsOf = (node: Node): ReadonlyArray<Node> => {
  const name = node.parent?.type === "VariableDeclarator" ? nameOf(node.parent.id) : undefined
  return name === undefined ? [node] : reads(blockOf(node), name)
}

const listAt = (call: ESTree.CallExpression): List => {
  const { parent } = call
  const declared = parent.type === "VariableDeclarator" ? parent : undefined
  const list = taken(declared?.id, blockOf(call))
  const member = memberKey(call)
  return {
    call,
    name: nameOf(declared?.id),
    uses: (key) => (member === key ? [parent] : uses(list, key)).flatMap(readsOf),
    isGivenWhole: declared === undefined ? member === undefined : givenWhole(list)
  }
}

const rowsOf = (list: List): ReadonlyArray<InlineFunction> =>
  list.uses("rows").flatMap(({ parent }) =>
    parent?.type === "MemberExpression" && parent.parent.type === "CallExpression" && parent.parent.callee === parent
      ? parent.parent.arguments.filter(isFunction)
      : []
  )

const nameOf = (node: Node | undefined): string | undefined => node?.type === "Identifier" ? node.name : undefined

const given = (call: ESTree.CallExpression): ReadonlyArray<Node> =>
  call.arguments.flatMap((argument): ReadonlyArray<Node> =>
    argument.type === "ObjectExpression"
      ? argument.properties.map((entry) => entry.type === "Property" ? entry.value : entry.argument)
      : [argument]
  )

export const formAt = (call: ESTree.CallExpression): DrawnForm | undefined => {
  const view = viewOf(call)
  const h = nameOf(call.arguments[0])
  if (view === undefined || h === undefined) return undefined

  const source = drawnBy(call)?.source
  const region = ancestors(call).findLast(isFunction) ?? programOf(call)
  const otherViews = callsIn(region).flatMap((other) => {
    const otherView = viewOf(other)
    return otherView === undefined || isInside(call, other) ? [] : [otherView]
  })
  const isOurs = (node: Node) => !otherViews.some((other) => isInside(node, other))
  const parts = taken(view.params[0], view)
  const part = (name: "root" | "submit" | "array") => callsOf(parts, name)
  const lists = part("array").map(listAt)
  const roots = uses(parts, "root")

  return {
    call,
    view,
    drawn: (component) =>
      callsIn(region).filter((candidate) => {
        if (nameOf(candidate.arguments[0]) !== h || !isOurs(candidate)) return false
        const drawn = drawnBy(candidate)
        return drawn?.component === component && drawn.source === source
      }),
    part,
    lists,
    rows: lists.flatMap(rowsOf),
    isKept: (node) => isInVariable(node, isInside(node, view) ? view : region),
    made: madeBy(call, source),
    hasUnseenHelper: callsIn(region).some((candidate) =>
      /^[a-z]/.test(calledName(candidate) ?? "")
      && given(candidate).some((node) => [h, ...parts.whole].includes(nameOf(node) ?? "") || roots.includes(node))
      && isOurs(candidate)
      && (isInside(candidate, view) || isInVariable(candidate, region))
    )
  }
}

/** `A.Input(…)`, or `Field(…)` after `const { Input: Field } = form.make(…)`, inside a form or not. */
export const isInput = (call: ESTree.CallExpression): boolean =>
  drawnBy(call)?.component === "Input" && nameOf(call.arguments[0]) !== undefined
  && call.arguments[1] !== undefined && call.arguments[1].type !== "ObjectExpression"

/** The value of an attribute in the `attrs` of an `Input`. */
export const attributeOf = (call: ESTree.CallExpression, name: string): Node | undefined => {
  const value = property(property(call.arguments[2], "attrs"), name)
  // Last, because it goes through the whole file.
  return value !== undefined && isInput(call) ? value : undefined
}

/** A rule that looks at each form of the file. */
export const formVisitor = (check: (form: DrawnForm) => void) => ({
  CallExpression: (call: ESTree.CallExpression) => {
    const form = formAt(call)
    if (form !== undefined) check(form)
  }
})
