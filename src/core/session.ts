import { Option, Predicate, Result, Schema } from "effect"
import type { Node } from "./meta.ts"
import { contains } from "./path.ts"
import { change, type FormState, init, rejections, reset, submit } from "./state.ts"
import type { FieldError } from "./validate.ts"

export interface Session<E extends { readonly path: string } = FieldError> {
  readonly state: FormState
  readonly shown: ReadonlyArray<E>
  /** `undefined` until something validates this draft. */
  readonly isValid: boolean | undefined
}

export const sessionSchema = <E extends { readonly path: string } = FieldError>() =>
  Schema.declare((value): value is Session<E> => Predicate.isObject(value) && "state" in value && "shown" in value)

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
  paths: ReadonlySet<string>,
  /** The field edited or left. One that holds a list has the errors on its items, wherever they moved. */
  field: string
): Session<E> => {
  const own = [...paths].some((path) => contains(field, path))
  return Result.match(decoder.check(session.state.draft), {
    onSuccess: () => ({ ...session, shown: [], isValid: true }),
    onFailure: (errors) => ({
      ...session,
      shown: errors.filter(({ path }) => paths.has(path) || (own && contains(field, path))),
      isValid: false
    })
  })
}

// One of the errors on show may depend on another field. New ones wait for a submit.
export const changeField = <E extends { readonly path: string }>(
  root: Node,
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string,
  value: unknown
): Session<E> => {
  const state = change(root, session.state, path, value)
  if (state === session.state) return session
  const next: Session<E> = { ...session, state, isValid: undefined }
  return session.shown.length === 0 ? next : recheck(decoder, next, shownPaths(session), path)
}

export const leaveField = <E extends { readonly path: string }>(
  decoder: Decoder<unknown, E>,
  session: Session<E>,
  path: string
): Session<E> =>
  session.state.edited.some((edited) => contains(edited, path))
    ? recheck(decoder, session, new Set([...shownPaths(session), path]), path)
    : session

// A submit the schema stops keeps `edited`: the server's errors on those fields are still out of date.
export const trySubmit = <T, E extends { readonly path: string }>(
  decoder: Decoder<T, E>,
  session: Session<E>
): { readonly session: Session<E>; readonly value: Option.Option<T> } =>
  Result.match(decoder.take(session.state.draft), {
    onSuccess: (value) => ({
      session: { state: submit(session.state), shown: [], isValid: true },
      value: Option.some(value)
    }),
    onFailure: (shown) => ({
      session: { ...session, state: { ...session.state, submitted: true }, shown, isValid: false },
      value: Option.none()
    })
  })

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
