import type { ESTree } from "@oxlint/plugins"
import {
  calledName,
  givenWhole,
  type InlineFunction,
  isFunction,
  localNames,
  memberKey,
  type Node,
  property,
  reads,
  taken
} from "./ast.ts"

/**
 * The names read from a parameter, `({ label }) => label` or `(f) => f.label`. `undefined` when it is given whole to
 * something else.
 */
export const namesUsed = (fn: InlineFunction, index: number): ReadonlySet<string> | undefined => {
  const from = taken(fn.params[index], fn)
  if (givenWhole(from) || fn.params.some(({ type }) => type === "RestElement")) return undefined
  return new Set([
    ...from.named.flatMap(({ key, local }) => reads(fn, local).length > 0 ? [key] : []),
    ...from.whole.flatMap((local) => reads(fn, local)).flatMap((node) => memberKey(node) ?? [])
  ])
}

/** Where a parameter is read. */
export const parameterReads = (fn: InlineFunction, index: number): ReadonlyArray<Node> =>
  fn.params.slice(index, index + 1).flatMap(localNames).flatMap((local) => reads(fn, local))

/**
 * The wrapper written inline in `Form.withWrapper`, `init` or `extend`. Other libraries have an `extend` too, so there
 * only a function with the three parameters of a wrapper counts.
 */
export const wrapperIn = (call: ESTree.CallExpression): InlineFunction | undefined => {
  const name = calledName(call)
  if (name === "withWrapper") return call.arguments.find(isFunction)
  const isOurs = name === "init" || name === "extend"
  const wrapper = isOurs ? property(call.arguments[0], "wrapper") : undefined
  return isFunction(wrapper) && (name === "init" || wrapper.params.length === 3) ? wrapper : undefined
}

export const inBackticks = (names: ReadonlyArray<string>): ReadonlyArray<string> => names.map((name) => `\`${name}\``)
