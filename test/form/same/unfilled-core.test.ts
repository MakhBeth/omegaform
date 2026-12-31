import { Result } from "effect"
import { issuesFor } from "../../../src/core/form/all.ts"
import { keepOnly, onPage, withoutBlank } from "../../../src/core/form/blank.ts"
import { fresh, start } from "../../../src/core/form/draft.ts"
import { begin, type Model } from "../../../src/core/form/model.ts"
import { kindAt } from "../../../src/core/form/read.ts"
import { keysOf } from "../../../src/core/form/rows.ts"
import { formatIssue } from "../../../src/core/messages.ts"
import { child, get, set } from "../../../src/core/path.ts"
import { tests } from "../../core/unfilled.suite.ts"

/** The keys of every list, by its path with the keys of the rows around it. */
const keysIn = (model: Model, now = "", path = ""): ReadonlyArray<readonly [string, ReadonlyArray<number>]> => {
  const held = get(model.draft, now)
  if (typeof held !== "object" || held === null) return []
  if (!Array.isArray(held)) {
    return Object.keys(held).flatMap((name) => keysIn(model, child(now, name), child(path, name)))
  }
  const { keys } = keysOf(model, now)
  return [[path, keys], ...keys.flatMap((key, index) => keysIn(model, child(now, `${index}`), child(path, `#${key}`)))]
}

tests({
  leaveOut: (schema, initial, lists = "all", added) => {
    const { ast } = schema
    const draft = start(ast, initial)
    const row = added === undefined ? undefined : kindAt(ast, added, draft)?.list?.rest[0]
    const model = begin(row === undefined || added === undefined ? draft : set(draft, child(added, "0"), fresh(row)))
    const filled = withoutBlank(ast, model.draft, lists)
    const result = issuesFor(schema)(filled.draft)
    const left = keepOnly(model, filled)
    const pathOf = (path: string) => onPage(filled, { path, issues: [] }).path
    return {
      saved: Result.isSuccess(result)
        ? result.success
        : result.failure.map((issue) => formatIssue({ ...issue, path: pathOf(issue.path) }, undefined)),
      page: left.draft,
      keys: Object.fromEntries(keysIn(left)),
      blanks: Object.keys(left.at["given"] ?? {})
    }
  }
})
