import { Result } from "effect"
import { validatorFor } from "../../src/core/messages.ts"
import { describe } from "../../src/core/meta.ts"
import { startSession } from "../../src/core/session.ts"
import { addRow } from "../../src/core/state.ts"
import { errorsOnPage, keepOnly, withoutUnfilled } from "../../src/core/unfilled.ts"
import { tests } from "./unfilled.suite.ts"

tests({
  leaveOut: (schema, initial, lists = "all", added) => {
    const root = describe(schema)
    const before = startSession(root, initial).state
    const start = added === undefined ? before : addRow(root, before, added)
    const filled = withoutUnfilled(root, start.draft, lists)
    const result = errorsOnPage(validatorFor(schema)(filled.draft), filled.kept)
    const state = keepOnly(start, filled)
    return {
      saved: Result.isSuccess(result) ? result.success : result.failure,
      page: state.draft,
      keys: state.rowKeys,
      blanks: state.blanks
    }
  }
})
