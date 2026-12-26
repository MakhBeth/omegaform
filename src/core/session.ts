import { Effect, Option, Predicate, Result, Schema, SchemaIssue, SchemaTransformation } from "effect"
import { fromJson, toJson } from "./json.ts"
import { hidesSecret, isLeaf, lookup, type Node } from "./meta.ts"
import { contains, segments } from "./path.ts"
import { addRow, change, followRows, type FormState, init, rejections, removeRow, reset, submit } from "./state.ts"
import type { FieldError } from "./validate.ts"

export interface Session<E extends { readonly path: string } = FieldError> {
  readonly state: FormState
  readonly shown: ReadonlyArray<E>
  /** `undefined` until something validates this draft. */
  readonly isValid: boolean | undefined
}

/** Whether a secret of `node` has a value. */
const tellsSecret = (node: Node | undefined, value: unknown): boolean => {
  if (node === undefined || value === undefined || value === null || value === "") return false
  if (isLeaf(node)) return hidesSecret(node.ast)
  if (!Predicate.isObjectOrArray(value)) return node.type === "union" && tellsSecret(node.leaf, value)
  return Object.entries(value).some(([key, inside]) => tellsSecret(lookup(node, key, value), inside))
}

/**
 * With `root`, a session goes from the server to the browser with the page, so the form goes on from the elements and
 * the text already there. One with a secret or a file doesn't: the browser then draws the form from the start.
 */
export const sessionSchema = <E extends { readonly path: string } = FieldError>(root?: Node) => {
  const isSession = (value: unknown): value is Session<E> =>
    Predicate.isObject(value) && "state" in value && "shown" in value
  const forbid = (message: string) => Effect.fail(new SchemaIssue.Forbidden({ message }))
  return Schema.declare(isSession, root && {
    toCodecJson: () =>
      Schema.link<Session<E>>()(
        Schema.Json,
        SchemaTransformation.transformEffect({
          decode: (json) => {
            const session = fromJson(json)
            return isSession(session) ? Effect.succeed(session) : forbid("not the state of a form")
          },
          encode: (session) => {
            const { baseline, draft } = session.state
            if (tellsSecret(root, draft) || tellsSecret(root, baseline)) return forbid("the form holds a secret")
            return Option.match(toJson(session), {
              onNone: () => forbid("the form holds a value JSON can't say, such as a file"),
              onSome: (json) => Effect.succeed(json)
            })
          }
        })
      )
  })
}

export const Session = sessionSchema()

export type Validate<T, E extends { readonly path: string } = FieldError> = (
  draft: unknown
) => Result.Result<T, ReadonlyArray<E>>

export interface Decoder<T, E extends { readonly path: string } = FieldError> {
  readonly check: Validate<T, E>
  /** Forgets the value it hands out: whoever gets it may change its dates or wipe its secrets. */
  readonly take: Validate<T, E>
}

export const decoderFor = <T, E extends { readonly path: string } = FieldError>(
  validate: Validate<T, E>
): Decoder<T, E> => {
  const known = new WeakMap<object, ReturnType<Validate<T, E>>>()
  const check: Validate<T, E> = (draft) => {
    if (!Predicate.isObjectOrArray(draft)) return validate(draft)
    const before = known.get(draft)
    if (before !== undefined) return before
    const result = validate(draft)
    known.set(draft, result)
    return result
  }
  return {
    check,
    take: (draft) => {
      const result = check(draft)
      if (Result.isSuccess(result) && Predicate.isObjectOrArray(draft)) known.delete(draft)
      return result
    }
  }
}

export const startSession = <E extends { readonly path: string } = FieldError>(
  root: Node,
  initial?: unknown
): Session<E> => ({
  state: init(root, initial),
  shown: [],
  isValid: undefined
})

const shownPaths = <E extends { readonly path: string }>({ shown }: Session<E>): ReadonlySet<string> =>
  new Set(shown.map(({ path }) => path))

const recheck = <E extends { readonly path: string }>(
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  shows: (path: string) => boolean
): Session<E> =>
  Result.match(decoder.check(session.state.draft), {
    onSuccess: () => ({ ...session, shown: [], isValid: true }),
    onFailure: (errors) => ({ ...session, shown: errors.filter(({ path }) => shows(path)), isValid: false })
  })

/** One control for a whole list shows the errors of its items, wherever they moved. */
const inControl = (paths: ReadonlySet<string>, field: string) => {
  const own = [...paths].some((path) => contains(field, path))
  return (path: string) => paths.has(path) || (own && contains(field, path))
}

// One of the errors on show may depend on another field. New ones wait for a submit.
export const changeField = <E extends { readonly path: string }>(
  root: Node,
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string,
  value: unknown,
  /** Whether one control draws all of `path`. Otherwise its fields show their own errors. */
  isControl: boolean
): Session<E> => {
  const state = change(root, session.state, path, value)
  if (state === session.state) return session
  const next: Session<E> = { ...session, state, isValid: undefined }
  if (session.shown.length === 0) return next
  const paths = shownPaths(session)
  return recheck(decoder, next, isControl ? inControl(paths, path) : (shown) => paths.has(shown))
}

// Fields that come with a new row or struct show their errors only on submit.
const keepingShown = <E extends { readonly path: string }>(
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  state: FormState
): Session<E> => {
  if (state === session.state) return session
  const next: Session<E> = { ...session, state, isValid: undefined }
  if (session.shown.length === 0) return next
  const paths = new Set(followRows(session.state.rowKeys, state.rowKeys, shownPaths(session)))
  return recheck(decoder, next, (path) => paths.has(path))
}

export const addRowTo = <E extends { readonly path: string }>(
  root: Node,
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string
): Session<E> => keepingShown(decoder, session, addRow(root, session.state, path))

export const addStructTo = <E extends { readonly path: string }>(
  root: Node,
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string
): Session<E> => keepingShown(decoder, session, change(root, session.state, path, {}))

export const removeRowFrom = <E extends { readonly path: string }>(
  root: Node,
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string,
  index: number
): Session<E> => keepingShown(decoder, session, removeRow(root, session.state, path, index))

// A change around the field, such as a new row, isn't one people made in it. The one of a tag counts on its union.
const isTouched = ({ edited }: FormState, path: string): boolean => {
  const keys = segments(path)
  return edited.includes(path) || (keys.at(-1) === "_tag" && edited.includes(keys.slice(0, -1).join(".")))
}

export const leaveField = <E extends { readonly path: string }>(
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string
): Session<E> => {
  if (!isTouched(session.state, path)) return session
  const paths = shownPaths(session)
  return recheck(decoder, session, (shown) => paths.has(shown) || contains(path, shown))
}

// A submit that is stopped keeps `edited`: the server's errors on those fields are still out of date.
export const trySubmit = <T, E extends { readonly path: string }>(
  decoder: Decoder<T, E>,
  session: Session<E>,
  stopped = false
): { readonly session: Session<E>; readonly value: Option.Option<T> } => {
  const stop = (shown: ReadonlyArray<E>) => ({
    session: { ...session, state: { ...session.state, submitted: true }, shown, isValid: false },
    value: Option.none()
  })
  const { draft } = session.state
  return Result.match(stopped ? decoder.check(draft) : decoder.take(draft), {
    onSuccess: (value) =>
      stopped
        ? stop([])
        : { session: { state: submit(session.state), shown: [], isValid: true }, value: Option.some(value) },
    onFailure: stop
  })
}

export const resetSession = <E extends { readonly path: string }>(session: Session<E>): Session<E> => ({
  state: reset(session.state),
  shown: [],
  isValid: undefined
})

export const clearSession = <E extends { readonly path: string }>(root: Node, session: Session<E>): Session<E> =>
  resetSession({ ...session, state: { ...init(root), nextKey: session.state.nextKey } })

export const visibleErrors = (session: Session, rejected: ReadonlyArray<FieldError>): ReadonlyArray<FieldError> => [
  ...session.shown,
  ...rejections(session.state, rejected)
]
