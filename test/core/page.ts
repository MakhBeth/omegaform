// What a page does to a form, one step at a time and without drawing it.
import { Option, Result, type Schema } from "effect"
import { memoize } from "effect/Function"
import type { Found } from "../../src/core/form/check.ts"
import { HalfDate, HalfNumber, HalfTime } from "../../src/core/form/half.ts"
import { isGiven, madeUpIn, remembering } from "../../src/core/form/missing.ts"
import { type Model, pathIn } from "../../src/core/form/model.ts"
import * as Rows from "../../src/core/form/row-edits.ts"
import { keysOf } from "../../src/core/form/rows.ts"
import { child, isIndex, segments } from "../../src/core/path.ts"
import { branching } from "../../src/form/branch.ts"
import { withFollowInitial } from "../../src/form/follow.ts"
import * as Form from "../../src/form/form.ts"
import { toEmpty, toStart } from "../../src/form/reset.ts"
import { answered, withSave } from "../../src/form/save.ts"
import { withSecrets } from "../../src/form/secrets.ts"
import { withUnions } from "../../src/form/unions.ts"
import { writing as write } from "../../src/form/write.ts"

export const pendingNumber = (text: string) => HalfNumber.make({ text })
export const pendingTime = (text: string) => HalfTime.make({ text })
export const pendingDate = (parts: typeof HalfDate.Type["parts"]) => HalfDate.make({ parts })

type AnySchema = Schema.Top

/** The state of a form, with what the page gave it. */
export interface State extends Model {
  readonly initial: unknown
}

const never = () => {
  throw new Error("nothing is saved here")
}

const whole = memoize((schema: AnySchema) => {
  const { form } = Form.make("Example", schema as Schema.Codec<unknown, unknown>)
  return withSave(withUnions(withSecrets(Form.fromSpec(form))), never)
})

/** The form without its save, so a submit hands out the value. */
const checking = memoize((schema: AnySchema) => {
  const { form } = Form.make("Example", schema as Schema.Codec<unknown, unknown>)
  const made = withUnions(withSecrets(Form.fromSpec(form))).form
  return { ...made, settle: remembering(made.settle) }
})

const after = (state: State, model: Model): State => model === state ? state : { ...model, initial: state.initial }

const run = <V>(schema: AnySchema, state: State, message: Form.Message | { step: Form.Step<V>; value: V }): State =>
  after(state, message.step(state, message.value as never, checking(schema)).model)

export const init = (schema: AnySchema, initial?: unknown): State => {
  const form = checking(schema)
  return { ...form.begin({ initial }, form), initial }
}

/** What a control does with a new value, and when people leave it. */
const controlAt = (path: string) => {
  const own = branching({ path, target: path } as Parameters<typeof branching>[0])
  return {
    change: own.change ?? ((value: unknown) => write(path, value)),
    blur: own.blur ?? (() => ({ step: Form.leave, value: { path } }))
  }
}

export const change = (schema: AnySchema, state: State, path: string, value: unknown): State =>
  run(schema, state, controlAt(path).change(value))

export const leave = (schema: AnySchema, state: State, path: string): State =>
  run(schema, state, controlAt(path).blur() as Form.Message)

export const clearField = (schema: AnySchema, state: State, path: string): State =>
  change(schema, state, path, undefined)

export const addRow = (schema: AnySchema, state: State, list: string, value?: unknown): State =>
  after(state, Rows.addRow(checking(schema), state, list, value))

export const removeRow = (schema: AnySchema, state: State, list: string, index: number): State =>
  after(state, Rows.removeRow(checking(schema), state, list, index))

export const rows = (state: State, list: string) =>
  keysOf(state, list).keys.map((key, index) => ({
    key,
    index,
    path: child(list, String(index))
  }))

/** The path an input in a row has, with the key of each row. */
export const rowPath = (state: State, path: string): string =>
  segments(path).reduce(({ made, now }, segment) => {
    const key = isIndex(segment) ? keysOf(state, now).keys[Number(segment)] : undefined
    return { now: child(now, segment), made: child(made, key === undefined ? segment : `#${key}`) }
  }, { now: "", made: "" }).made

export const indexPath = (state: State, path: string): string | undefined => pathIn(state, path)

export const reset = (state: State): State => after(state, toStart(state, undefined, undefined as never).model)
export const clear = (schema: AnySchema, state: State): State => run(schema, state, { step: toEmpty, value: undefined })

/** A submit of values that are right. */
export const submit = (schema: AnySchema, state: State): State => {
  const form = checking(schema)
  return after(state, form.submit(state, undefined, { ...form, check: Result.succeed }).model)
}

/** A submit, and the value it hands out. */
export const trySubmit = (schema: AnySchema, state: State) => {
  const form = checking(schema)
  const { model, submitted } = form.submit(state, undefined, form)
  return { state: after(state, model), value: Option.map(Option.fromUndefinedOr(submitted), ({ value }) => value) }
}

const pathsOf = (found: ReadonlyArray<Found>) => [...new Set(found.map(({ path }) => path))]

/** Where an error shows. */
export const shown = (schema: AnySchema, state: State): ReadonlyArray<string> => {
  const form = checking(schema)
  return pathsOf(form.found(state, form))
}

/** Where an error shows once the server refused these. */
export const refused = (schema: AnySchema, state: State, paths: ReadonlyArray<string>): ReadonlyArray<string> => {
  const { form } = whole(schema)
  const said = Object.fromEntries(paths.map((path) => [path, [{ path, message: "refused" }]]))
  return pathsOf(form.found({ ...state, at: { ...state.at, refused: said } }, form))
}

/** After the server took what was `sent`, which may be before the edits in `state`. */
export const saved = (state: State, sent: State): State => {
  const saving = { ...state, at: { ...state.at, saving: { sent: sent.draft } } }
  return after(state, answered(saving, undefined, undefined as never).model)
}

/** The fields `isOut` picks that nobody can see and nobody gave a value. */
export const unfilled = (schema: AnySchema, state: State, isOut: (name: string) => boolean): ReadonlyArray<string> => {
  const { ast, open } = checking(schema)
  const initial = open?.(state.initial) ?? state.initial
  return madeUpIn(ast, state.draft, isOut).filter((path) => !isGiven(state, initial, path))
}

/** The form once the page gives it another `initial`. */
export const follow = (schema: AnySchema, state: State, initial: unknown): State => {
  const { form } = withFollowInitial({ form: checking(schema) })
  const message = form.onProps?.({ initial }, { initial: state.initial })
  if (message === undefined) return state
  return { ...message.step(state, undefined as never, form, { initial }).model, initial }
}
