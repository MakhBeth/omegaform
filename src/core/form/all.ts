/** The words of every input at once, and with them the check of a draft without a form. */
import { Result, Schema, type SchemaAST as AST } from "effect"
import type { ValidationIssue } from "../check.ts"
import { checkFor, type Found } from "./check.ts"
import { choiceWords } from "./choice-words.ts"
import { dateWords, readDay } from "./date-words.ts"
import { emailWords } from "./email-words.ts"
import { issueOf } from "./issue.ts"
import { numberWords } from "./number-words.ts"
import { rowsWords } from "./rows-words.ts"
import { hiding, opened, unwrapped } from "./secrets.ts"
import { mapLeaves } from "./walk.ts"
import { timeWords } from "./time-words.ts"
import { tagging } from "./unions.ts"
import type { Words } from "./words.ts"

// `rowsWords` last: a list of options says something else about its length.
export const every: ReadonlyArray<Words> = [emailWords, dateWords, timeWords, numberWords, choiceWords, rowsWords]

const readFirst = (words: ReadonlyArray<Words>): Words["read"] => (facts) => {
  for (const { read } of words) {
    const said = read(facts)
    if (said !== undefined) return said
  }
  return undefined
}

/** Said about a password or a file that a post had, and the page that draws it again doesn't. */
export const againTexts = { "validation.again": "Enter it again" }

/** Reads the issues of any value. Their texts are in `Messages.everything`. */
export const everyWord: Words = { read: readFirst(every.slice(0, -1)), texts: {} }

/** An issue as `Draft.check` gives it. The length of a list has two texts: for options, and for rows. */
export const wholeIssue = (found: Found, ast: AST.AST, draft: unknown): ValidationIssue => {
  const said = issueOf(found, ast, draft, everyWord.read)
  const rows = issueOf(found, ast, draft, rowsWords.read)
  // SAFETY: a key of our own never has a message, and one of the schema has `.errors.` in it.
  const issue = { path: found.path, ...said } as ValidationIssue
  if ("message" in issue || "message" in rows || !rows.key.startsWith("validation.rows")) return issue
  // SAFETY: only `rowsWords` has these keys.
  return { ...issue, rows } as ValidationIssue
}

/** Checks a draft that no form holds. A form itself never lets such a day in. */
export const issuesFor = <T, E>(schema: Schema.Codec<T, E>) => {
  const ast = opened(schema.ast)
  const check = hiding(ast, tagging(ast, checkFor(Schema.make<Schema.Codec<T, unknown>>(ast))))
  return (given: unknown): Result.Result<T, ReadonlyArray<ValidationIssue>> => {
    const draft = mapLeaves(ast, unwrapped(given), readDay)
    return Result.mapError(check(draft), (all) => all.map((found) => wholeIssue(found, ast, draft)))
  }
}
