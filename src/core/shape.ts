import type { Redacted } from "effect"
import type { PendingNumber } from "./draft.ts"
import type { At, Path } from "./path.ts"

export type Initial<E> = E extends Redacted.Redacted<unknown> ? E
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Initial<E[K]> }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Initial<E[K]> }

/** What the form holds while people type: half a number, the text of a secret, an emptied row. */
export type Draft<E> = E extends number ? E | PendingNumber
  : E extends Redacted.Redacted<infer A> ? A extends number ? A | PendingNumber : A
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Draft<E[K]> | undefined }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Draft<E[K]> }

/** Only a struct is there from the start. */
export type RootDraft<T, E> = [Extract<T, Redacted.Redacted<unknown>>] extends [never]
  ? E extends ReadonlyArray<unknown> ? Draft<E> | undefined
  : [Path<E, 1>] extends [never] ? Draft<E> | undefined
  : Draft<E>
  : Draft<E> | undefined

/** Whether both types are the same. `any` and `never` match nothing. */
export type Same<A, V> = 0 extends 1 & A ? false
  : 0 extends 1 & V ? false
  : [A] extends [never] ? false
  : [A] extends [V] ? [V] extends [A] ? true : false
  : false

/** The paths of `P` whose field holds exactly `V`, or nothing. */
export type Holds<E, P extends string, V> = P extends unknown
  ? Same<NonNullable<At<E, P>>, V> extends true ? P : never
  : never
