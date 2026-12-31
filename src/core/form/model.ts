/** The state of a form, and what an edit does to it. */
import { Result, type SchemaAST as AST } from "effect"
import type { Check, Found } from "./check.ts"
import { emptyAgain, unclearIn } from "./draft.ts"

export interface Model {
  readonly draft: unknown
  /** What the form started from, or saved last. */
  readonly baseline: unknown
  readonly submitted: boolean
  /** Paths changed since the last submit. */
  readonly edited: ReadonlyArray<string>
  /** Paths whose errors show. */
  readonly shown: ReadonlyArray<string>
  /** Emptied fields that branches of a union say in different ways. */
  readonly unclear: ReadonlyArray<string>
  /** While it saves. */
  readonly busy: boolean
  /** A pointer pressed the submit button, and its submit is still to come. */
  readonly pressed: boolean
  /** What the modules on the page keep about a field, by name and then by path. It moves along when a row goes. */
  readonly at: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/** What a form checks its values with. */
export interface Rules {
  readonly ast: AST.AST
  readonly check: Check<unknown>
}

export const begin = (draft: unknown): Model => ({
  draft,
  baseline: draft,
  submitted: false,
  edited: [],
  shown: [],
  unclear: [],
  busy: false,
  pressed: false,
  at: {}
})

export const pathsOf = (found: ReadonlyArray<Found>): ReadonlyArray<string> => [
  ...new Set(found.map(({ path }) => path))
]

export const wrongIn = ({ check }: Rules, draft: unknown, paths: ReadonlyArray<string>): ReadonlyArray<Found> =>
  paths.length === 0
    ? []
    : Result.match(check(draft), {
        onSuccess: () => [],
        onFailure: (all) => all.filter(({ path }) => paths.includes(path))
      })

const withOne = (paths: ReadonlyArray<string>, path: string) => [...new Set([...paths, path])]

/** After an edit. What was wrong and is right now stops showing; new errors wait for the next submit. */
export const changed = (rules: Rules, model: Model, next: unknown, path: string): Model => {
  if (next === model.draft) return model
  const unclear = unclearIn(rules.ast, next, withOne(model.unclear, path))
  const draft = emptyAgain(rules.ast, next, unclear)
  return {
    ...model,
    draft,
    unclear,
    edited: withOne(model.edited, path),
    shown: pathsOf(wrongIn(rules, draft, model.shown))
  }
}

/** The path of a value, from the path of an input. In a row that one also has the key of the row: `people.0#3.name`. */
export const indexed = (path: string): string => path.replace(/#\d+/g, "")
