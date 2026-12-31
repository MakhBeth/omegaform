/** Every check is the schema's. This finds where each thing is wrong, and leaves the words to `Messages`. */
import { Predicate, Result, Schema, type SchemaAST as AST, type SchemaIssue } from "effect"
import { child, parentOf } from "../path.ts"
import { kindAt } from "./read.ts"
import type { Said } from "./words.ts"

/** What is wrong at a path: the schema's issues around it, from the outside in. */
export interface Found {
  readonly path: string
  readonly issues: ReadonlyArray<SchemaIssue.Issue>
  /** What to say, from someone else than the schema. */
  readonly said?: Said
  /** The value it is about, when the draft has another one there. */
  readonly held?: unknown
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
  // A row that isn't there: the list lacks it.
  const isRow = Predicate.isTagged(issue, "MissingKey") && (kindAt(ast, parentOf(path), draft)?.list?.rest.length ?? 0) > 0
  return [{ path: isRow ? parentOf(path) : path, issues }]
}

/** With `isTaken` the value goes out of the form, which then must not give the same one again. */
export type Check<T> = (draft: unknown, isTaken?: boolean) => Result.Result<T, ReadonlyArray<Found>>

export const checkFor = <T, E>(schema: Schema.Codec<T, E>): Check<T> => {
  const decode = Schema.decodeUnknownResult(schema)
  let last: readonly [draft: unknown, answer: ReturnType<Check<T>>] | undefined
  let isOut = false
  // Every part of a page that shows what is wrong asks about the same draft.
  return (draft, isTaken) => {
    if (last?.[0] !== draft || last === undefined || (isTaken && isOut)) {
      isOut = false
      const answer = decode(draft, { errors: "all", reportInput: true })
      last = [draft, Result.mapError(answer, ({ issue }) => find(schema.ast, draft, issue, ""))]
    }
    isOut ||= isTaken === true && Result.isSuccess(last[1])
    return last[1]
  }
}
