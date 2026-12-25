// Compile-time checks, run by `pnpm check`. Nothing here executes.
import type { Redacted } from "effect"
import type { At, NamedPath, Path, PathAt } from "../../src/core/path.ts"

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const same = <A, B>(_: Equal<A, B>) => {}

interface User {
  readonly name: string
  readonly age?: number
  readonly born: Date
  readonly password: Redacted.Redacted<string>
  readonly address: { readonly city: string } | null
  readonly users: ReadonlyArray<{ readonly name: string }>
  readonly pet: { readonly _tag: "Cat"; readonly lives: number } | { readonly _tag: "Dog"; readonly trick: string } | null
}

interface Tuples {
  readonly pair: readonly [string, { readonly n: number }]
  readonly some: readonly [{ readonly head: string }, ...ReadonlyArray<{ readonly row: number }>]
}

interface Odd {
  readonly url: URL
  readonly map: ReadonlyMap<string, number>
  readonly bytes: Uint8Array
  readonly any: any
  readonly unknown: unknown
  readonly record: { readonly [key: string]: number }
  readonly both: { readonly name: string; readonly [key: `x-${string}`]: string }
  readonly 1: { readonly one: string }
}

interface Comment {
  readonly text: string
  readonly parent: Comment | null
  readonly replies: ReadonlyArray<Comment>
}

interface Team {
  readonly people: ReadonlyArray<{
    readonly name: string
    readonly phones: ReadonlyArray<{ readonly number: string }>
  }>
  readonly address?: { readonly owners: ReadonlyArray<{ readonly name: string }> } | null
  readonly links: ReadonlyArray<string>
  readonly pet: User["pet"]
}

const path = <T>() => <P extends Path<T>>(_: P) => {}
const user = path<User>()
const comment = path<Comment>()
const tuples = path<Tuples>()
const odd = path<Odd>()
const team = (_: NamedPath<Team>) => {}

export const cases = () => {
  user("name")
  user("address")
  user("address.city")
  user("users")
  user("users.0")
  user("users.0.name")
  user(`users.${1 as number}.name`)
  user("pet._tag")
  user("pet.lives")
  user("pet.trick")
  comment("replies.0.replies.1.text")
  comment("parent.parent.text")

  tuples("pair.0")
  tuples("pair.1.n")
  tuples("some.0.head")
  tuples("some.7.row")
  // @ts-expect-error only the first row is a head
  tuples("some.1.head")
  // @ts-expect-error a pair has two positions
  tuples("pair.2")
  // @ts-expect-error each with its own type
  tuples("pair.0.n")

  odd("url")
  odd("map")
  odd("bytes")
  odd("any")
  odd("unknown")
  odd("record")
  odd("both.name")
  odd("1.one")
  // @ts-expect-error an object with methods is a leaf
  odd("url.href")
  // @ts-expect-error so is a map
  odd("map.size")
  // @ts-expect-error and a byte array
  odd("bytes.length")
  // @ts-expect-error a record has no keys of its own
  odd("record.a")
  // @ts-expect-error nothing to say about any
  odd("any.a")

  // @ts-expect-error unknown nested key
  user("address.town")
  // @ts-expect-error unknown key in a row
  user("users.0.surname")
  // @ts-expect-error rows are addressed by number
  user("users.first")
  // @ts-expect-error a Date is a leaf
  user("born.getTime")
  // @ts-expect-error so is a Redacted
  user("password.label")
  // @ts-expect-error and a string
  user("name.length")

  same<At<User, "name">, string>(true)
  same<NonNullable<At<User, "age">>, number>(true)
  same<At<User, "address.city">, string>(true)
  same<At<User, "users.0.name">, string>(true)
  same<At<User, "users.0">, { readonly name: string }>(true)
  same<At<User, "pet._tag">, "Cat" | "Dog">(true)
  same<At<User, "pet.trick">, string>(true)
  same<At<User, "nope">, never>(true)
  same<At<Odd, "1.one">, string>(true)
  same<At<Odd, "both.name">, string>(true)
  same<At<Odd, "record.a">, never>(true)
  same<At<Odd, "url.href">, never>(true)
  same<At<Tuples, "pair.0">, string>(true)
  same<At<Tuples, "pair.1.n">, number>(true)
  same<At<Tuples, "pair.2">, never>(true)
  same<At<Tuples, "some.0.head">, string>(true)
  same<At<Tuples, "some.1">, { readonly row: number }>(true)
  same<At<Tuples, "some.7.row">, number>(true)
  same<At<Tuples, `some.${number}`>, { readonly head: string } | { readonly row: number }>(true)
  // `Path` can't rule this one out, since "0" is a number like any other. `At` can.
  same<At<Tuples, "some.0.row">, never>(true)
  same<At<Comment, "replies.0.parent.text">, string>(true)

  team("people")
  team("people.name")
  team("people.phones.number")
  team("pet._tag")
  team("pet.trick")
  // @ts-expect-error a name holds no row
  team("people.0")
  // @ts-expect-error at any depth
  team("people.0.name")
  // @ts-expect-error unknown name
  team("nope")

  same<PathAt<Team, "people.name">, `people.${number}.name`>(true)
  same<PathAt<Team, "people.phones.number">, `people.${number}.phones.${number}.number`>(true)
  same<PathAt<Team, "address.owners.name">, `address.owners.${number}.name`>(true)
  same<PathAt<Team, "links">, "links">(true)
}
