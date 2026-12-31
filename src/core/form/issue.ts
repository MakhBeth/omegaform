/** What is wrong at a path, in no language: the key of a text and its params, or what the schema itself says. */
import { Predicate, SchemaAST as AST, type SchemaIssue } from "effect"
import { get } from "../path.ts"
import { isErrorKey, type Params } from "../trans.ts"
import type { Found } from "./check.ts"
import { kindAt } from "./read.ts"
import { type Facts, lengthIn, type Said, say, type Words } from "./words.ts"

/** What the schema says where an issue is. The issues that only lead to one inside say nothing. */
const annotationsOf = (issue: SchemaIssue.Issue): unknown =>
  "filter" in issue
    ? issue.filter.annotations
    : "issue" in issue || Predicate.isTagged(issue, "Composite")
      ? undefined
      : get(issue, "annotations") ?? get(issue, "ast.annotations")

/** A message the schema writes, the outermost first. The text a filter returns has its `key` on the filter. */
const written = (issues: ReadonlyArray<SchemaIssue.Issue>): Said | undefined => {
  let around: unknown
  for (const issue of issues) {
    const own = annotationsOf(issue)
    if ("filter" in issue) around = own
    const message = get(own, issue._tag.endsWith("Key") ? `message${issue._tag}` : "message")
    if (!Predicate.isString(message)) continue
    const from = Predicate.isTagged(issue, "InvalidValue") && get(own, "key") === undefined ? around : own
    const key = get(from, "key")
    // SAFETY: who writes a key of its own gives the params its text takes.
    return Predicate.isString(key) && isErrorKey(key) ? { message, key, params: get(from, "params") as Params } : { message }
  }
  return undefined
}

const lengthText = (facts: Facts): Said | undefined => {
  const length = lengthIn(facts)
  if (length === undefined) return undefined
  if (!length.isLow) return say("validation.string.maxLength", { maxLength: length.most })
  return length.least === 1
    ? say("validation.empty")
    : say("validation.string.minLength", { minLength: length.least })
}

const otherwise = ({ last }: Facts): Said => {
  const isEmpty = last === undefined || Predicate.isTagged(last, "MissingKey")
    || (Predicate.isTagged(last, "InvalidType") && (last.input === undefined || AST.isString(last.ast)))
  return say(isEmpty ? "validation.empty" : "validation.not_a_valid")
}

/** What is wrong at a path, in no language. */
export const issueOf = ({ held, isSecret, issues, path, said }: Found, ast: AST.AST, draft: unknown, read?: Words["read"]): Said => {
  const facts: Facts = {
    last: issues.at(-1),
    filter: issues.find((issue) => "filter" in issue),
    held: held ?? get(draft, path),
    isSecret,
    // An error on the tag of a union is about the union.
    kind: kindAt(ast, path.replace(/\.?_tag$/, ""), draft)
  }
  return said ?? written(issues) ?? read?.(facts) ?? lengthText(facts) ?? otherwise(facts)
}
