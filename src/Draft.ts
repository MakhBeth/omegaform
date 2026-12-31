/**
 * The values of a form while people edit them: plain data, without a page. Every function returns another draft and
 * leaves the given one as it is.
 *
 * **Example** (Editing and checking)
 *
 * ```ts
 * const draft = Draft.make(Supplier, { name: "Ada" })
 *
 * const edited = pipe(draft, Draft.set("name", "Grace"), Draft.addRow("contacts"))
 *
 * Draft.isDirty(edited) // true
 * Draft.check(edited) // the decoded value, or every issue with its path
 * ```
 */
import { Equal, Predicate, Result, type Schema, type Types } from "effect"
import { dual } from "effect/Function"
import * as Pipeable from "effect/Pipeable"
import { issuesFor } from "./core/form/all.ts"
import { writeBranch } from "./core/form/branch.ts"
import { wholeDays } from "./core/form/days.ts"
import * as Values from "./core/form/draft.ts"
import { begin, changed, type Model, type Rules } from "./core/form/model.ts"
import * as Rows from "./core/form/row-edits.ts"
import { opened, unwrapped } from "./core/form/secrets.ts"
import { choose, settle } from "./core/form/unions.ts"
import type { ValidationIssue } from "./core/issue.ts"
import * as Path from "./core/path.ts"
import type { Draft as Edited, Initial, Listed, RootDraft } from "./core/shape.ts"

const TypeId = "~OmegaForm/Draft"

/** The values of a `T` while people edit them, as an `E`. */
export interface Draft<out T, in out E> extends Pipeable.Pipeable {
  readonly [TypeId]: {
    readonly _E: Types.Invariant<E>
  }
  readonly schema: Schema.Codec<T, E>
  readonly state: Model
}

/** What is wrong at a path, in no language: `Messages.format` says it. The path `""` is the whole form. */
export type Issue = ValidationIssue

type Row<E, P extends string> = Path.At<E, P> extends infer List
  ? NonNullable<List> extends ReadonlyArray<infer Item> ? Initial<Item> : never
  : never

/** Takes only a draft with a field at `P` that holds a `V`. Otherwise the error says which path it is about. */
type Holding<E, P extends string, V> = P extends Path.Path<E>
  ? [V] extends [Path.At<E, P> | null | undefined] ? unknown : { readonly "~WrongValueAt": P }
  : { readonly "~NoSuchField": P }

/** Takes only a draft with a list at `P`. */
type Listing<E, P extends string> = P extends Path.Path<E>
  ? [P & Listed<E, P>] extends [never] ? { readonly "~NoListAt": P } : unknown
  : { readonly "~NoSuchField": P }

// `Holding` and `Listing` check the path. That `path` is also a `Path<E>` only offers the paths while typing: with
// `P extends Path<E>`, TypeScript forgets the draft of a call inside another.

const variance = { _E: (e: never) => e }

const withState = <T, E>(schema: Schema.Codec<T, E>, state: Model): Draft<T, E> =>
  // SAFETY: the variance is there only for the types.
  Object.assign(Object.create(Pipeable.Prototype), { [TypeId]: variance, schema, state }) as never

// Nobody sees an error of a draft before `check`, so an edit has nothing to look at.
const rulesOf = <T, E>({ ast }: Schema.Codec<T, E>): Rules => ({
  ast: opened(ast),
  check: Result.succeed,
  choose,
  settle
})

const startOf = <T, E>(schema: Schema.Codec<T, E>, initial?: Initial<E>): Model => {
  const { ast } = rulesOf(schema)
  return begin(wholeDays(ast, Values.start(ast, unwrapped(initial))))
}

const written = <V>(rules: Rules, model: Model, path: string, value: V): Model => {
  const { ast } = rules
  if (Rows.isNowhere(ast, model.draft, path)) return model
  const isTag = Path.segments(path).at(-1) === "_tag"
  const draft = isTag
    ? writeBranch(ast, model.draft, path, value)
    : Values.write(ast, model.draft, path, value, choose)
  return changed(rules, model, wholeDays(ast, draft), path)
}

/**
 * The values a form starts from: `initial`, and what the schema gives the fields it leaves out.
 *
 * @category constructors
 */
export const make = <T, E>(schema: Schema.Codec<T, E>, initial?: Initial<E>): Draft<T, E> =>
  withState(schema, startOf(schema, initial))

/**
 * Every value, encoded and not checked. Any field may be missing.
 *
 * @category getters
 */
// SAFETY: a draft starts from its schema, and takes only values for its paths.
export const values = <T, E>(self: Draft<T, E>): RootDraft<T, E> => self.state.draft as RootDraft<T, E>

/**
 * The value at a path, or `undefined` where there is none yet.
 *
 * @category getters
 */
export const get: {
  <const P extends string>(
    path: P
  ): <T, E>(self: Draft<T, E> & Holding<E, P, never>) => Edited<Path.At<E, P>> | undefined
  <T, E, const P extends string>(
    self: Draft<T, E> & Holding<NoInfer<E>, P, never>,
    path: P | Path.Path<NoInfer<E>>
  ): Edited<Path.At<NoInfer<E>, P>> | undefined
} = dual(2, (self: Draft<never, never>, path: string) => Path.get(self.state.draft, path))

/**
 * Writes a value. `null`, `undefined` and `""` empty the field in the way the schema takes: `null`, no key,
 * `undefined` or an empty value. Where the branches of a union say it in different ways, it is one that the schema
 * accepts, also after later edits.
 *
 * @category combinators
 */
export const set: {
  <const P extends string, const V>(
    path: P,
    value: V
  ): <T, E>(self: Draft<T, E> & Holding<E, P, V>) => Draft<T, E>
  <T, E, const P extends string, const V>(
    self: Draft<T, E> & Holding<NoInfer<E>, P, V>,
    path: P | Path.Path<NoInfer<E>>,
    value: V
  ): Draft<T, E>
} = dual(3, <T, E, V>(self: Draft<T, E>, path: string, value: V) =>
  withState(self.schema, written(rulesOf(self.schema), self.state, path, value)))

/**
 * Adds a row at the end of a list: the one given, or an empty one.
 *
 * @category combinators
 */
export const addRow: {
  <const P extends string>(path: P): <T, E>(self: Draft<T, E> & Listing<E, P>) => Draft<T, E>
  <T, E, const P extends string>(
    self: Draft<T, E> & Listing<NoInfer<E>, P>,
    path: P | Path.Path<NoInfer<E>>,
    row?: Row<NoInfer<E>, P>
  ): Draft<T, E>
} = dual((args) => Predicate.hasProperty(args[0], TypeId), <T, E, V>(self: Draft<T, E>, path: string, row?: V) =>
  withState(self.schema, Rows.addRow(rulesOf(self.schema), self.state, path, row)))

/**
 * Takes out a row, counted from 0. The ones after it move up.
 *
 * @category combinators
 */
export const removeRow: {
  <const P extends string>(path: P, index: number): <T, E>(self: Draft<T, E> & Listing<E, P>) => Draft<T, E>
  <T, E, const P extends string>(
    self: Draft<T, E> & Listing<NoInfer<E>, P>,
    path: P | Path.Path<NoInfer<E>>,
    index: number
  ): Draft<T, E>
} = dual(3, <T, E>(self: Draft<T, E>, path: string, index: number) =>
  withState(self.schema, Rows.removeRow(rulesOf(self.schema), self.state, path, index)))

/**
 * Whether anything differs from the start.
 *
 * @category getters
 */
export const isDirty = <T, E>(self: Draft<T, E>): boolean =>
  !Equal.equals(self.state.draft, self.state.baseline)

/**
 * Back to the values it was made with.
 *
 * @category combinators
 */
export const reset = <T, E>(self: Draft<T, E>): Draft<T, E> =>
  withState(self.schema, begin(self.state.baseline))

/**
 * Starts again from what the schema gives, without `initial`. To empty one field, `set` it to `undefined`.
 *
 * @category combinators
 */
export const clear = <T, E>(self: Draft<T, E>): Draft<T, E> => make(self.schema)

/**
 * Decodes the values with the schema: the decoded value, or everything that is wrong.
 *
 * @category decoding
 */
export const check = <T, E>(self: Draft<T, E>): Result.Result<T, ReadonlyArray<Issue>> =>
  issuesFor(self.schema)(self.state.draft)
