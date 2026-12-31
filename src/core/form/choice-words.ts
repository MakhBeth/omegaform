/** The words of inputs that offer something to choose from. */
import { Predicate, SchemaAST as AST } from "effect"
import { tagsOf } from "./read.ts"
import { lengthIn, say, type Words } from "./words.ts"

const optionsOf = (ast: AST.AST | undefined): string | undefined =>
  ast !== undefined && AST.isUnion(ast) && ast.types.every(AST.isLiteral)
    ? ast.types.map(({ literal }) => literal).join(", ")
    : undefined

export const choiceWords: Words = {
  read: (facts) => {
    const { held, kind, last } = facts
    const length = Array.isArray(held) ? lengthIn(facts) : undefined
    if (length !== undefined) {
      if (!length.isLow) return say("validation.array.maxLength", { maxLength: length.most })
      return length.least === 1
        ? say("validation.empty")
        : say("validation.array.minLength", { minLength: length.least })
    }
    if (Predicate.isTagged(last, "AnyOf")) {
      const tags = kind?.isUnion === true && kind.leaves.length === 0 ? [...new Set(kind.structs.flatMap(tagsOf))] : []
      if (tags.length > 0 && held === undefined) return say("validation.empty")
      const message = tags.length > 0 ? tags.join(", ") : optionsOf(last.ast)
      return message === undefined ? undefined : say("validation.not_a_valid", { type: "select", message })
    }
    if (!Predicate.isTagged(last, "InvalidType") || last.input === undefined) return undefined
    if (AST.isBoolean(last.ast)) return say("validation.not_a_valid", { type: "boolean" })
    const message = AST.isArrays(last.ast) ? optionsOf(last.ast.rest[0]) : undefined
    return message === undefined ? undefined : say("validation.not_a_valid", { type: "multiple", message })
  },
  texts: {
    "validation.array.minLength": ({ minLength }) => `Choose at least ${minLength}`,
    "validation.array.maxLength": ({ maxLength }) => `Choose ${maxLength} or fewer`,
    "validation.not_a_valid": ({ message, type }) => {
      if (type === "boolean") return "Choose yes or no"
      return message === undefined ? undefined : `Choose from ${message}`
    }
  }
}
