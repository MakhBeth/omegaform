/** What is wrong at a path, in no language: the key of a text and its params, or what the schema itself says. */
import { Predicate, SchemaAST as AST, type SchemaIssue } from "effect"
import { get } from "../path.ts"
import { isErrorKey } from "../trans.ts"
import type { Found } from "./check.ts"
import { kindAt, noteOf } from "./read.ts"
import { type Facts, lengthIn, type Said, say, type Words } from "./words.ts"

const annotationsOf = (issue: SchemaIssue.Issue): unknown => {
  if (Predicate.isTagged(issue, "Filter")) return issue.filter.annotations
  // The others only lead to the issue inside.
  if ("issue" in issue || Predicate.isTagged(issue, "Composite")) return undefined
  return "annotations" in issue ? issue.annotations : "ast" in issue ? issue.ast.annotations : undefined
}

/** A message the schema writes, the outermost first. The text a filter returns has its `key` on the filter. */
const written = (issues: ReadonlyArray<SchemaIssue.Issue>): Said | undefined => {
  let around: unknown
  for (const issue of issues) {
    const own = annotationsOf(issue)
    if (Predicate.isTagged(issue, "Filter")) around = own
    const isAboutKey = Predicate.isTagged(issue, "MissingKey") || Predicate.isTagged(issue, "UnexpectedKey")
    const message = get(own, isAboutKey ? `message${issue._tag}` : "message")
    if (!Predicate.isString(message)) continue
    const from = Predicate.isTagged(issue, "InvalidValue") && get(own, "key") === undefined ? around : own
    const [key, params] = [get(from, "key"), get(from, "params")]
    if (!Predicate.isString(key) || !isErrorKey(key)) return { message }
    return Predicate.isReadonlyObject(params) ? { message, key, params } : { message, key }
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

const otherwise = ({ kind, last }: Facts): Said => {
  const isEmpty = last === undefined || Predicate.isTagged(last, "MissingKey")
    || (Predicate.isTagged(last, "InvalidType") && (last.input === undefined || AST.isString(last.ast)))
  if (isEmpty) return say("validation.empty")
  const isEmail = Predicate.isTagged(last, "InvalidValue") && noteOf(kind?.leaves[0] ?? [], "format") === "email"
  return say(isEmail ? "validation.email.invalid" : "validation.not_a_valid")
}

const isFilter = (issue: SchemaIssue.Issue): issue is SchemaIssue.Filter => Predicate.isTagged(issue, "Filter")

/** What is wrong at a path, in no language. */
export const issueOf = ({ issues, path }: Found, ast: AST.AST, draft: unknown, read?: Words["read"]): Said => {
  const facts: Facts = {
    last: issues.at(-1),
    filter: issues.find(isFilter),
    held: get(draft, path),
    // An error on the tag of a union is about the union.
    kind: kindAt(ast, path.replace(/\.?_tag$/, ""), draft)
  }
  return written(issues) ?? read?.(facts) ?? lengthText(facts) ?? otherwise(facts)
}
