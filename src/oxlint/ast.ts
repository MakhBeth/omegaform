import type { ESTree } from "@oxlint/plugins"
import { Array as Arr, Function, Option, Order, pipe, Predicate } from "effect"

export type Node = ESTree.Node
export type InlineFunction = ESTree.ArrowFunctionExpression | ESTree.Function

const notChildren = ["parent", "tokens", "comments"]

const isNode = (value: Node | string | null): value is Node => Predicate.isObject(value) && "type" in value

const children = (node: Node): ReadonlyArray<Node> =>
  Object.entries(node).flatMap(([key, value]) => notChildren.includes(key) ? [] : Arr.ensure(value).filter(isNode))

const walk = (node: Node): ReadonlyArray<Node> => [node, ...children(node).flatMap(walk)]

/** The node itself first, then the rest in source order. */
export const descendants: (node: Node) => ReadonlyArray<Node> = Function.memoize(walk)

/** Nearest first, `stop` excluded. */
export const ancestors = (node: Node, stop?: Node): ReadonlyArray<Node> =>
  node.parent === null || node.parent === stop ? [] : [node.parent, ...ancestors(node.parent, stop)]

export const isInside = (node: Node, container: Node): boolean =>
  container.range[0] <= node.range[0] && node.range[1] <= container.range[1]

const isCall = (node: Node): node is ESTree.CallExpression => node.type === "CallExpression"

export const callsIn = (node: Node): ReadonlyArray<ESTree.CallExpression> => descendants(node).filter(isCall)

/** The key of `a.key`, `a["key"]`, `{ key: … }` and `{ "key": … }`. */
const keyOf = (key: Node, computed: boolean): string | undefined => {
  if (key.type === "Identifier") return computed ? undefined : key.name
  return key.type === "Literal" && Predicate.isString(key.value) ? key.value : undefined
}

/** `A.Form(…)` and `Form(…)` → "Form". */
export const calledName = ({ callee }: ESTree.CallExpression): string | undefined => {
  if (callee.type === "Identifier") return callee.name
  return callee.type === "MemberExpression" ? keyOf(callee.property, callee.computed) : undefined
}

/** `A.Form(…)` → "A", `Form(…)` → undefined. */
export const calledOn = ({ callee }: ESTree.CallExpression): string | undefined =>
  callee.type === "MemberExpression" && callee.object.type === "Identifier" ? callee.object.name : undefined

/** `form` in `form.a(…).b(…)`. */
export const chainStart = (node: Node): Node => {
  if (node.type === "CallExpression") return chainStart(node.callee)
  return node.type === "MemberExpression" ? chainStart(node.object) : node
}

/** The calls up to this one in its chain, last first: `h.button.key(k).disabled(x)`. */
export const chainBefore = (node: Node | undefined): ReadonlyArray<ESTree.CallExpression> => {
  if (node?.type !== "CallExpression") return []
  return [node, ...chainBefore(node.callee.type === "MemberExpression" ? node.callee.object : undefined)]
}

/** The calls that follow this one in its chain: `submit(b).children(c).disabled(x)`. */
export const chainAfter = (call: ESTree.CallExpression): ReadonlyArray<ESTree.CallExpression> => {
  const next = call.parent.type === "MemberExpression" && call.parent.object === call ? call.parent.parent : undefined
  return next?.type === "CallExpression" && next.callee === call.parent ? [next, ...chainAfter(next)] : []
}

/** The value of `key` in an object literal. */
export const property = (node: Node | undefined, key: string): Node | undefined =>
  node?.type === "ObjectExpression"
    ? node.properties
        .flatMap((entry) => entry.type === "Property" && keyOf(entry.key, entry.computed) === key ? [entry.value] : [])
        .at(-1)
    : undefined

export const isUndefined = (node: Node): boolean => node.type === "Identifier" && node.name === "undefined"

export const isFunction = (node: Node | undefined): node is InlineFunction =>
  node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression" || node?.type === "FunctionDeclaration"

export const programOf = (node: Node): Node => Option.getOrElse(Arr.last(ancestors(node)), () => node)

const importsOf: (program: Node) => ReadonlyArray<string> = Function.memoize((program: Node) =>
  descendants(program).flatMap((node) =>
    node.type === "ImportDeclaration" && /^effect(\/|$)/.test(node.source.value)
      ? node.specifiers.map(({ local }) => local.name)
      : []
  )
)

/** Local names imported from `effect` or `effect/…`. */
export const effectImports = (node: Node): ReadonlyArray<string> => importsOf(programOf(node))

/** Whether a call is on Effect's `Match`, also as `M` after `import { Match as M }`. */
export const isOnMatch = (call: ESTree.CallExpression): boolean => {
  const name = calledOn(call)
  return name === "Match" || descendants(programOf(call)).some((node) => {
    if (node.type === "ImportSpecifier") {
      return node.local.name === name && node.imported.type === "Identifier" && node.imported.name === "Match"
    }
    return node.type === "ImportDeclaration" && node.source.value === "effect/Match"
      && node.specifiers.some(({ local }) => local.name === name)
  })
}

/** What a pattern takes from a value: `{ submit: send }` names a part of it, `parts` and `...rest` hold it whole. */
export interface Taken {
  readonly scope: Node
  readonly named: ReadonlyArray<{ readonly key: string; readonly local: string }>
  readonly whole: ReadonlyArray<string>
}

const takenBy = (pattern: Node | undefined): Omit<Taken, "scope"> => {
  if (pattern?.type === "AssignmentPattern") return takenBy(pattern.left)
  if (pattern?.type === "Identifier") return { named: [], whole: [pattern.name] }
  if (pattern?.type !== "ObjectPattern") return { named: [], whole: [] }
  return {
    named: pattern.properties.flatMap((entry) => {
      if (entry.type !== "Property") return []
      const key = keyOf(entry.key, entry.computed)
      return key === undefined ? [] : takenBy(entry.value).whole.map((local) => ({ key, local }))
    }),
    whole: pattern.properties.flatMap((entry) => entry.type === "RestElement" ? takenBy(entry.argument).whole : [])
  }
}

/** Follows `const { submit } = parts` in the scope too. */
export const taken = (pattern: Node | undefined, scope: Node): Taken => {
  const first = takenBy(pattern)
  const later = descendants(scope).flatMap((node) =>
    node.type === "VariableDeclarator" && node.id.type === "ObjectPattern"
    && node.init?.type === "Identifier" && first.whole.includes(node.init.name)
      ? [takenBy(node.id)]
      : []
  )
  return {
    scope,
    named: [first, ...later].flatMap(({ named }) => named),
    whole: [first, ...later].flatMap(({ whole }) => whole)
  }
}

export const localNames = (pattern: Node): ReadonlyArray<string> => {
  const { named, whole } = takenBy(pattern)
  return [...whole, ...named.map(({ local }) => local)]
}

export const isRead = (node: Node): boolean => {
  const { parent } = node
  if (parent?.type === "MemberExpression") return parent.object === node || parent.computed
  if (parent?.type === "Property") return parent.value === node && parent.parent.type !== "ObjectPattern"
  return parent?.type !== "VariableDeclarator" || parent.id !== node
}

export const reads = (scope: Node, local: string): ReadonlyArray<Node> =>
  descendants(scope).filter((node) =>
    node.type === "Identifier" && node.name === local && isRead(node)
    && !ancestors(node, scope).some((around) => isFunction(around) && around.params.flatMap(localNames).includes(local))
    && !(isFunction(scope) && scope.params.some((param) => isInside(node, param)))
  )

/** `rows` when the node is the `people` of `people.rows`. */
export const memberKey = (node: Node): string | undefined =>
  node.parent?.type === "MemberExpression" && node.parent.object === node
    ? keyOf(node.parent.property, node.parent.computed)
    : undefined

/** Where `key` is read, as `send` or as `parts.submit`. */
export const uses = ({ named, scope, whole }: Taken, key: string): ReadonlyArray<Node> => [
  ...named.flatMap((name) => name.key === key ? reads(scope, name.local) : []),
  ...whole.flatMap((local) => reads(scope, local)).flatMap((node) =>
    memberKey(node) === key && node.parent !== null ? [node.parent] : []
  )
]

/** Whether the value goes somewhere this file doesn't show: `draw(parts)`. */
export const givenWhole = ({ scope, whole }: Taken): boolean =>
  whole.flatMap((local) => reads(scope, local)).some((node) =>
    memberKey(node) === undefined
    && !(node.parent?.type === "VariableDeclarator" && node.parent.id.type === "ObjectPattern")
  )

/** The calls of what `uses` finds. */
export const callsOf = (from: Taken, key: string): ReadonlyArray<ESTree.CallExpression> =>
  uses(from, key).flatMap(({ parent, range }) =>
    parent?.type === "CallExpression" && parent.callee.range[0] === range[0] && parent.callee.range[1] === range[1]
      ? [parent]
      : []
  )

/** The nearest declaration that `node` sees, among the ones `matches` accepts. */
export const declarationSeen = (
  node: Node,
  matches: (declarator: ESTree.VariableDeclarator) => boolean
): ESTree.VariableDeclarator | undefined =>
  pipe(
    descendants(programOf(node)),
    Arr.filter((candidate) => candidate.type === "VariableDeclarator"),
    Arr.filter((declarator) => matches(declarator) && isInside(node, blockOf(declarator))),
    // Of the blocks around a node, the innermost starts last.
    Arr.sortBy(Order.mapInput(Order.Number, (declarator) => blockOf(declarator).range[0])),
    Arr.last,
    Option.getOrUndefined
  )

export const blockOf = (node: Node): Node =>
  ancestors(node).find(({ type }) => type === "BlockStatement") ?? programOf(node)

export const isInVariable = (node: Node, stop?: Node): boolean =>
  ancestors(node, stop).some(({ type }) => type === "VariableDeclarator")

/** The functions whose parameters an expression names: two rows called `row` may be of two lists. */
export const rowsIn = (expression: Node): ReadonlyArray<Node | undefined> =>
  descendants(expression).flatMap((node) =>
    node.type === "Identifier" && isRead(node)
      ? [ancestors(node).find((around) => isFunction(around) && around.params.flatMap(localNames).includes(node.name))]
      : []
  )

export const haveSameItems = (
  some: ReadonlyArray<Node | undefined>,
  others: ReadonlyArray<Node | undefined>
): boolean =>
  some.length === others.length && Arr.zip(some, others).every(([one, other]) => one === other)
