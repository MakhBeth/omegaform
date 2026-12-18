import type { Redacted } from "effect"
import type { PendingNumber } from "./draft.ts"
import type { At, Path } from "./path.ts"

/** The values a form can start from: any part of the encoded side `E`. */
export type Initial<E> = E extends Redacted.Redacted<unknown> ? E
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Initial<E[K]> }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Initial<E[K]> }

/**
 * What a form over the encoded side `E` holds while people type: fields may be missing, a number may be half
 * typed, a secret is plain text, and an emptied row is `undefined`.
 */
export type Draft<E> = E extends number ? E | PendingNumber
  : E extends Redacted.Redacted<infer A> ? A
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Draft<E[K]> | undefined }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Draft<E[K]> }

/**
 * The draft of a whole form that decodes `E` into `T`. A struct is there from the start, with whatever fields it has.
 * Any other root, such as a tuple or a secret, may have no value yet.
 */
export type RootDraft<T, E> = [Extract<T, Redacted.Redacted<unknown>>] extends [never]
  ? E extends ReadonlyArray<unknown> ? Draft<E> | undefined
  : [Path<E, 1>] extends [never] ? Draft<E> | undefined
  : Draft<E>
  : Draft<E> | undefined

type Same<A, V> = 0 extends 1 & A ? false
  : [A] extends [never] ? false
  : [A] extends [V] ? [V] extends [A] ? true : false
  : false

/** The paths of `P` whose field holds exactly `V`, or nothing, checked one by one. `any` doesn't count. */
export type Holds<E, P extends string, V> = P extends unknown
  ? Same<NonNullable<At<E, P>>, V> extends true ? P : never
  : never
