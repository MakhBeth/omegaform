import { Option, Predicate, Result, Schema } from "effect"
import type { Node } from "./meta.ts"
import { contains } from "./path.ts"
import { change, type FormState, init, rejections, reset, submit } from "./state.ts"
import type { FieldError } from "./validate.ts"

export interface Session {
  readonly state: FormState
  readonly shown: ReadonlyArray<FieldError>
  /** `undefined` until something validates this draft. */
  readonly isValid: boolean | undefined
}

export const Session = Schema.declare((value): value is Session =>
  Predicate.isObject(value) && "state" in value && "shown" in value
)

export type Validate<T> = (draft: unknown) => Result.Result<T, ReadonlyArray<FieldError>>

export interface Decoder<T> {
  readonly check: Validate<T>
  /** Forgets the value it hands out: whoever gets it may change its dates or wipe its secrets. */
  readonly take: Validate<T>
}

export const decoderFor = <T>(validate: Validate<T>): Decoder<T> => {
  const known = new WeakMap<object, ReturnType<Validate<T>>>()
  const check: Validate<T> = (draft) => {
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

export const startSession = (root: Node, initial?: unknown): Session => ({
  state: init(root, initial),
  shown: [],
  isValid: undefined
})

const shownPaths = ({ shown }: Session): ReadonlySet<string> => new Set(shown.map(({ path }) => path))

const recheck = (decoder: Decoder<unknown>, session: Session, paths: ReadonlySet<string>): Session =>
  Result.match(decoder.check(session.state.draft), {
    onSuccess: () => ({ ...session, shown: [], isValid: true }),
    onFailure: (errors) => ({ ...session, shown: errors.filter(({ path }) => paths.has(path)), isValid: false })
  })

// One of the errors on show may depend on another field. New ones wait for a submit.
export const changeField = (
  root: Node,
  decoder: Decoder<unknown>,
  session: Session,
  path: string,
  value: unknown
): Session => {
  const state = change(root, session.state, path, value)
  if (state === session.state) return session
  const next: Session = { ...session, state, isValid: undefined }
  return session.shown.length === 0 ? next : recheck(decoder, next, shownPaths(session))
}

export const leaveField = (decoder: Decoder<unknown>, session: Session, path: string): Session =>
  session.state.edited.some((edited) => contains(edited, path))
    ? recheck(decoder, session, new Set([...shownPaths(session), path]))
    : session

// A submit the schema stops keeps `edited`: the server's errors on those fields are still out of date.
export const trySubmit = <T>(
  decoder: Decoder<T>,
  session: Session
): { readonly session: Session; readonly value: Option.Option<T> } =>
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

export const resetSession = (session: Session): Session => ({
  state: reset(session.state),
  shown: [],
  isValid: undefined
})

export const visibleErrors = (session: Session, rejected: ReadonlyArray<FieldError>): ReadonlyArray<FieldError> => [
  ...session.shown,
  ...rejections(session.state, rejected)
]
