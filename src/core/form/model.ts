/** The state of a form, and what an edit does to it. */
import { Result, type SchemaAST as AST } from "effect"
import type { Check, Found } from "./check.ts"
import type { Choose } from "./draft.ts"
import { contains } from "../path.ts"

export interface Model {
  readonly draft: unknown
  /** What the form started from, or saved last. */
  readonly baseline: unknown
  readonly submitted: boolean
  /** Paths changed since the last submit. */
  readonly edited: ReadonlyArray<string>
  /** Paths whose errors show. */
  readonly shown: ReadonlyArray<string>
  /** Whether this very draft was checked. */
  readonly checked?: boolean
  /** While it saves. */
  readonly busy: boolean
  /** What the modules on the page keep about a field, by name and then by path. It moves along when a row goes. */
  readonly at: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/** What a form checks its values with. */
export interface Rules {
  readonly ast: AST.AST
  readonly check: Check<unknown>
  /** For a union whose branches say "empty" in different ways. */
  readonly choose?: Choose
  readonly settle?: (ast: AST.AST, model: Model, next: unknown, path: string) => Pick<Model, "at" | "draft">
}

/** Reads the values of a draft in another way. */
export type Reads = (draft: unknown) => unknown

export const begin = (draft: unknown): Model => ({
  draft,
  baseline: draft,
  submitted: false,
  edited: [],
  shown: [],
  busy: false,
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

/** After an edit. What was wrong and is right now stops showing; new errors wait for the next submit. */
export const changed = (rules: Rules, model: Model, next: unknown, path: string): Model => {
  if (next === model.draft) return model
  const settled = { ...model, draft: next, ...rules.settle?.(rules.ast, model, next, path) }
  return {
    ...settled,
    checked: model.shown.length > 0,
    // Nobody has written in a field that started again with what is around it.
    edited: [...model.edited.filter((one) => !contains(path, one)), path],
    shown: pathsOf(wrongIn(rules, settled.draft, model.shown))
  }
}

/** Whether a path changed since the last submit, or something around it or inside. */
export const isEdited = ({ edited }: Model, path: string): boolean =>
  edited.some((one) => contains(one, path) || (path !== "" && contains(path, one)))

/** The path of a value, from the path of an input: `people.#3.name` has the key of its row. */
const indexed = (path: string): string => path.replaceAll("#", "")

/** Finds where a path leads now, and `undefined` when its row is gone. */
export type Find = (model: Model, path: string) => string | undefined

/**
 * Where a path is now. Until a first row comes or goes, a key is an index. With it the module of the rows leaves here
 * how to find them.
 */
export const pathIn: Find = (model, path) =>
  // SAFETY: only that module writes here.
  ((model.at["find"]?.[""] ?? ((_, at) => indexed(at))) as Find)(model, path)
