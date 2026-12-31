/** Every check is the schema's. This finds where each thing is wrong, and leaves the words to `Messages`. */
import { Predicate, Result, Schema, type SchemaAST as AST, type SchemaIssue } from "effect"
import { child, parentOf } from "../path.ts"
import { kindAt, tagsOf } from "./read.ts"

/** What is wrong at a path: the schema's issues around it, from the outside in. */
export interface Found {
  readonly path: string
  readonly issues: ReadonlyArray<SchemaIssue.Issue>
  /** What to say, from someone else than the schema. */
  readonly message?: string
  /** Nothing may say what is there. */
  readonly isSecret?: boolean
}

const find = (
  ast: AST.AST,
  draft: unknown,
  issue: SchemaIssue.Issue,
  path: string,
  around: ReadonlyArray<SchemaIssue.Issue> = []
): ReadonlyArray<Found> => {
  const issues = [...around, issue]
  if (Predicate.isTagged(issue, "Pointer")) {
    return find(ast, draft, issue.issue, issue.path.reduce((at: string, key) => child(at, String(key)), path), issues)
  }
  if ("issue" in issue) return find(ast, draft, issue.issue, path, issues)
  const isUnion = Predicate.isTagged(issue, "AnyOf")
  // What the schema itself says about a union is about all of it.
  if ("issues" in issue && issue.issues.length > 0 && !(isUnion && issue.ast.annotations?.["message"] !== undefined)) {
    return issue.issues.flatMap((inner) => find(ast, draft, inner, path, isUnion ? [] : issues))
  }
  // No branch applied, so what is wrong is the tag.
  const kind = isUnion ? kindAt(ast, path, draft) : undefined
  const isTag = kind?.isUnion === true && kind.leaves.length === 0
    && kind.structs.some((struct) => tagsOf(struct).length > 0)
  // A row that isn't there: the list lacks it.
  const isRow = Predicate.isTagged(issue, "MissingKey") && (kindAt(ast, parentOf(path), draft)?.list?.rest.length ?? 0) > 0
  return [{ path: isTag ? child(path, "_tag") : isRow ? parentOf(path) : path, issues }]
}

export type Check<T> = (draft: unknown) => Result.Result<T, ReadonlyArray<Found>>

export const checkFor = <T, E>(schema: Schema.Codec<T, E>): Check<T> => {
  const decode = Schema.decodeUnknownResult(schema)
  return (draft) =>
    Result.mapError(decode(draft, { errors: "all", reportInput: true }), ({ issue }) => find(schema.ast, draft, issue, ""))
}
