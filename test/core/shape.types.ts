// Compile-time checks, run by `pnpm check`. Nothing here executes.
import type { Redacted } from "effect"
import type { Draft, Holds, Initial, RootDraft } from "../../src/core/shape.ts"

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const same = <A, B>(_: Equal<A, B>) => {}

interface User {
  readonly name: string
  readonly nick: string | null
  readonly bio?: string
  readonly age: number
  readonly country: "IT" | "DE"
  readonly password: Redacted.Redacted<string>
  readonly pin: Redacted.Redacted<number>
  readonly address: { readonly city: string } | null
  readonly rows: ReadonlyArray<{ readonly text: string; readonly count: number }>
  readonly tags: ReadonlyArray<string>
  readonly scores: { readonly [key: string]: number }
  readonly unknown: unknown
  readonly any: any
}

interface Comment {
  readonly text: string
  readonly parent: Comment | null
  readonly replies: ReadonlyArray<Comment>
}

const initial = (_: Initial<User>) => {}
const draft = (_: Draft<User>) => {}
const comment = (_: Initial<Comment>) => {}

export const cases = () => {
  // Every field may be left out, at any depth.
  initial({})
  initial({ address: {}, rows: [{ text: "x" }, {}], scores: { a: 1 }, unknown: 3, nick: null })
  comment({ parent: { parent: { text: "x" } }, replies: [{}] })
  // @ts-expect-error the wrong type for a field
  initial({ age: "3" })
  // @ts-expect-error a field the rows don't have
  initial({ rows: [{ nope: 1 }] })

  // A draft holds numbers being typed, and the plain text of a secret.
  const typing = { _tag: "PendingNumber", text: "-" } as const
  draft({ age: typing, rows: [{ count: typing }], password: "x", pin: 1 })
  draft({ pin: typing })
  same<Draft<User>["tags"], ReadonlyArray<string | undefined> | undefined>(true)

  // A struct is there from the start. Another root may have no value yet.
  same<RootDraft<User, User>, Draft<User>>(true)
  same<RootDraft<readonly [string], readonly [string]>, readonly [string | undefined] | undefined>(true)
  same<RootDraft<string, string>, string | undefined>(true)
  same<RootDraft<Redacted.Redacted<Comment>, Comment>, Draft<Comment> | undefined>(true)

  // Only the paths that hold exactly a string, whatever else they accept to be empty.
  same<Holds<User, "name", string>, "name">(true)
  same<Holds<User, "nick", string>, "nick">(true)
  same<Holds<User, "bio", string>, "bio">(true)
  same<Holds<User, "address.city", string>, "address.city">(true)
  same<Holds<User, `tags.${number}`, string>, `tags.${number}`>(true)
  same<Holds<User, "age", string>, never>(true)
  same<Holds<User, "country", string>, never>(true)
  same<Holds<User, "password", string>, never>(true)
  same<Holds<User, "address", string>, never>(true)
  same<Holds<User, "unknown", string>, never>(true)
  same<Holds<User, "any", string>, never>(true)
  // A path that may be one of several is checked one by one.
  same<Holds<User, "name" | "country", string>, "name">(true)
  same<Holds<User, "name" | "nick", string>, "name" | "nick">(true)
}
