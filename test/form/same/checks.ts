import { Result, type Schema } from "effect"
import { issuesFor } from "../../../src/core/form/all.ts"
import { formatIssue } from "../../../src/core/messages.ts"
import { resolveTrans, type TransInput } from "../../../src/core/trans.ts"

export type { FieldError } from "../../../src/core/check.ts"
export { issuesFor }

export const validatorFor = <T, E>(schema: Schema.Codec<T, E>, trans?: TransInput) => {
  const check = issuesFor(schema)
  return (draft: unknown) =>
    Result.mapError(check(draft), (issues) => issues.map((issue) => formatIssue(issue, resolveTrans(trans))))
}
