import type { Redacted, SchemaAST as AST } from "effect"
import type { HalfNumber } from "./form/half.ts"
import type { At, Each, NoRows, Path } from "./path.ts"

export type Initial<E> = E extends Redacted.Redacted<unknown> ? E
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Initial<E[K]> }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Initial<E[K]> }

type PendingNumber = typeof HalfNumber.Type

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

type IsUnion<V, All = V> = true extends (V extends unknown ? [All] extends [V] ? false : true : never) ? true : false

type OneOf<Tag> = Tag extends AST.LiteralValue
  ? string extends Tag ? never : number extends Tag ? never : { readonly _tag: Tag }
  : never

/** `{ _tag: "Cat" } | { _tag: "Dog" }` for a union of the two, `never` for anything else. */
export type TagOf<V> = IsUnion<V> extends true ? V extends { readonly _tag: infer Tag } ? OneOf<Tag> : never : never

type TagInBranch<B> = B extends [infer V] ? TagOf<NonNullable<V>> : never

/** The paths of `P` that hold a union with a `_tag`, in at least one branch of the ones around it. */
export type Tagged<E, P extends string> = P extends unknown ? [TagInBranch<Each<E, P>>] extends [never] ? never : P
  : never

type IsList<V> = 0 extends 1 & V ? false
  : [V] extends [never] ? false
  : [V] extends [ReadonlyArray<unknown>] ? number extends V["length"] ? true : false
  : false

type ListInBranch<B> = B extends [infer V] ? IsList<NonNullable<V>> : never

/** The paths of `P` that hold a list people can add to and take from, so no tuple, in at least one branch. */
export type Listed<E, P extends string> = P extends unknown ? true extends ListInBranch<Each<E, P>> ? P : never : never

type IsMissable<V> = 0 extends 1 & V ? false
  : null extends V ? true
  : undefined extends V ? true
  : false

/** The paths of `P` that hold a struct which can be missing: `null`, `undefined` or no key. */
export type Missable<E, P extends string> = P extends unknown
  ? IsMissable<At<E, P>> extends true
    ? NonNullable<At<E, P>> extends ReadonlyArray<unknown> ? never
    : [Path<NonNullable<At<E, P>>, 1>] extends [never] ? never
    : IsUnion<NonNullable<At<E, P>>> extends true ? never
    : P
  : never
  : never

type LacksFields<V> = V extends ReadonlyArray<unknown> ? true
  : V extends unknown ? [Path<V, 1>] extends [never] ? true : never
  : never

type RowsInBranch<B> = B extends [infer V]
  ? true extends IsList<NonNullable<V>>
    ? NonNullable<V> extends ReadonlyArray<infer Row>
      ? [NonNullable<Row>] extends [never] ? never : true extends LacksFields<NonNullable<Row>> ? never : true
    : never
  : never
  : never

/** The lists of structs in `E`, without row numbers: `people` and `people.phones`. */
export type RowsIn<E> = Path<E> extends infer P
  ? P extends string ? true extends RowsInBranch<Each<E, P>> ? Exclude<NoRows<P>, ""> : never : never
  : never
