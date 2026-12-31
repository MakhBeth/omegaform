// What the tests of the core call, answered by the small form's core.
import { Result, type Schema, type SchemaAST as AST } from "effect"
import { issuesFor } from "../../../src/core/form/all.ts"
import { writeBranch } from "../../../src/core/form/branch.ts"
import { start, write as writeValue } from "../../../src/core/form/draft.ts"
import { opened, unwrapped } from "../../../src/core/form/secrets.ts"
import { formatIssue } from "../../../src/core/messages.ts"
import { segments } from "../../../src/core/path.ts"
import { resolveTrans, type TransInput } from "../../../src/core/trans.ts"

interface Part {
  readonly ast: AST.AST
}

const initDraft = ({ ast }: Part, initial?: unknown) => start(opened(ast), unwrapped(initial))
const write = ({ ast }: Part, draft: unknown, path: string, value: unknown) =>
  (segments(path).at(-1) === "_tag" ? writeBranch : writeValue)(opened(ast), draft, path, value)
const clear = (root: Part, draft: unknown, path: string) => write(root, draft, path, undefined)

const validatorFor = <T, E>(schema: Schema.Codec<T, E>, trans?: TransInput) => {
  const check = issuesFor(schema)
  return (draft: unknown) =>
    Result.mapError(check(draft), (issues) => issues.map((issue) => formatIssue(issue, resolveTrans(trans))))
}

export const core = { clear, initDraft, issuesFor, validatorFor, write }
