import { Predicate, Result, Schema, type SchemaAST as AST, type SchemaIssue } from "effect"
import { child, get, parentOf } from "../path.ts"
import { annotationsOf, kindAt } from "./read.ts"
import type { Said } from "./words.ts"

export interface Found {
  readonly path: string
  readonly issues: ReadonlyArray<SchemaIssue.Issue>
  readonly said?: Said
  /** The value it is about, when the draft has another one there. */
  readonly held?: unknown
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
  if ("issue" in issue) {
    const keys = Predicate.isTagged(issue, "Pointer") ? issue.path : []
    return find(ast, draft, issue.issue, keys.reduce((at: string, key) => child(at, String(key)), path), issues)
  }
  const isUnion = Predicate.isTagged(issue, "AnyOf")
  // What the schema itself says about a union, or a check around it, is about all of it.
  const isSaid = isUnion && issues.some((one) => get(annotationsOf(one), "message"))
  if ("issues" in issue && issue.issues.length > 0 && !isSaid) {
    return issue.issues.flatMap((inner) => find(ast, draft, inner, path, isUnion ? [] : issues))
  }
  // A row that isn't there: the list lacks it.
  const isRow = Predicate.isTagged(issue, "MissingKey") && kindAt(ast, parentOf(path), draft)?.list?.rest[0] !== undefined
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
