import { SchemaAST as AST } from "effect"
import type { FieldMeta } from "../meta.ts"
import { isIso } from "./date-words.ts"
import { isDate } from "./draft.ts"
import { longest, numbersOf, shortest } from "./limits.ts"
import { endOf, isOwn, isRequired, type Kind, kindOf, noteOf, valuesIn, valuesOf } from "./read.ts"
import { labelOf } from "./secrets.ts"

// SAFETY: the entries are the ones of `fields` without those that are `undefined`, which is the type returned.
const defined = <A extends object>(fields: A): { [K in keyof A]?: Exclude<A[K], undefined> } =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as never

const finite = (value: number) => Number.isFinite(value) ? value : undefined

const secretIn = (steps: ReadonlyArray<AST.AST>): FieldMeta["secret"] => {
  const secret = steps.find((step) => isOwn(step, "Redacted"))
  if (secret === undefined) return undefined
  return { label: labelOf(secret) }
}

/** The `null` of a secret that holds one. It has no annotations, unlike a declaration of Effect. */
const isEmptyInside = (leaf: ReadonlyArray<AST.AST>) => {
  const end = endOf(leaf)
  return AST.isDeclaration(end) && end.annotations === undefined && secretIn(leaf) !== undefined
}

/** What takes any value comes before a literal: that is what people edit. */
const drawnFirst = (kind: Kind): Kind => {
  const leaves = kind.leaves.filter((leaf) => !isEmptyInside(leaf))
  const open = leaves.find((leaf) => valuesIn(endOf(leaf)).length === 0)
  return { ...kind, leaves: open === undefined ? leaves : [open, ...leaves.filter((leaf) => leaf !== open)] }
}

export const metaOf = (ast: AST.AST): FieldMeta | undefined => {
  const { list, structs } = kindOf(ast)
  return structs.length > 0 || list !== undefined ? undefined : leafOf(ast)
}

export const nullableOf = ({ nothing }: Kind): FieldMeta["nullable"] => {
  if (nothing.length === 0) return false
  return nothing[0] === null ? "null" : "undefined"
}

export const leafOf = (ast: AST.AST): FieldMeta => {
  const kind = drawnFirst(kindOf(ast))
  const { optional, steps } = kind
  const { leaves } = kind
  const [leaf = []] = leaves
  const end = endOf(leaf)
  const base = {
    ast,
    required: isRequired(ast),
    nullable: nullableOf(kind),
    optionalKey: optional,
    title: noteOf(steps, "title"),
    secret: secretIn(leaf)
  } as const
  const options = valuesOf(kind)
  if (valuesIn(end).length > 0) return { ...base, type: "select", options }
  if (leaf.some(isDate)) {
    return { ...base, type: "date", encoded: !AST.isString(end) ? "Date" : leaves.every(isIso) ? "iso" : "string" }
  }
  if (AST.isString(end)) {
    const limits = { minLength: finite(shortest(kind)), maxLength: finite(longest(kind)), format: noteOf(leaf, "format") }
    return { ...base, type: "string", ...defined(limits) }
  }
  if (AST.isNumber(end)) {
    const { integer, ...limits } = numbersOf(kind)
    return { ...base, type: "number", integer, ...defined(limits) }
  }
  return { ...base, type: AST.isBoolean(end) ? "boolean" : "unknown" }
}
