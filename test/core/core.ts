// What the tests of the core call: a draft without a form.
import { Result, type Schema, type SchemaAST as AST } from "effect"
import { issuesFor } from "../../src/core/form/all.ts"
import { writeBranch } from "../../src/core/form/branch.ts"
import { wholeDays } from "../../src/core/form/days.ts"
import { start, write as writeValue } from "../../src/core/form/draft.ts"
import { opened, unwrapped } from "../../src/core/form/secrets.ts"
import { choose } from "../../src/core/form/unions.ts"
import { segments } from "../../src/core/path.ts"
import type { ValidationIssue } from "../../src/core/issue.ts"
import type { TransInput } from "../../src/core/trans.ts"
import * as Messages from "../../src/Messages.ts"

interface Part {
  readonly ast: AST.AST
}

const initDraft = ({ ast }: Part, initial?: unknown) =>
  wholeDays(opened(ast), start(opened(ast), unwrapped(initial)))
const write = ({ ast }: Part, draft: unknown, path: string, value: unknown) =>
  wholeDays(
    opened(ast),
    segments(path).at(-1) === "_tag"
      ? writeBranch(opened(ast), draft, path, value)
      : writeValue(opened(ast), draft, path, value, choose)
  )
const clear = (root: Part, draft: unknown, path: string) => write(root, draft, path, undefined)

/** What an issue says, in the texts given or in English. With `asRows` a list is one of rows, not of options. */
export const formatIssue = (issue: ValidationIssue, trans: TransInput = {}, asRows = false) => ({
  path: issue.path,
  message: Messages.format(
    Messages.orElse(Messages.make(trans), Messages.everything),
    asRows && "rows" in issue ? { path: issue.path, ...issue.rows } : issue
  )
})

const validatorFor = <T, E>(schema: Schema.Codec<T, E>, trans?: TransInput) => {
  const check = issuesFor(schema)
  return (draft: unknown) =>
    Result.mapError(check(draft), (issues) => issues.map((issue) => formatIssue(issue, trans)))
}

export const core = { clear, initDraft, issuesFor, validatorFor, write }
