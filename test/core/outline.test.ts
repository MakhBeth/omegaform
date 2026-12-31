import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { start } from "../../src/core/form/draft.ts"
import { begin } from "../../src/core/form/model.ts"
import { type Block, leavesOut, outline, type Selection } from "../../src/core/form/outline.ts"
import { placesAt } from "../../src/core/form/read.ts"
import { segments } from "../../src/core/path.ts"
import { isDrawable } from "../../src/form/any.ts"

const brief = (blocks: ReadonlyArray<Block>): string =>
  blocks.map((block) => {
    switch (block.type) {
      case "field":
        return block.path
      case "custom":
        return `*${block.path}`
      case "undrawn":
        return `!${block.path}`
      case "absent":
        return `+${block.path}`
      case "tag":
        return `tag ${block.path}`
      case "section":
        return `${block.path}(${brief(block.blocks)})`
      case "list":
        return `${block.path}[${
          block.rows.map(({ blocks, path }) => `${path.split(".").at(-1)}(${brief(blocks)})`).join(" ")
        }]`
    }
  }).join(" ")

export interface Options extends Selection {
  readonly order?: ReadonlyArray<string>
  readonly initial?: unknown
  readonly drawn?: ReadonlyArray<string>
}

interface Subject {
  readonly blocksOf: (schema: Schema.Top, options?: Options) => ReadonlyArray<Block>
  /** Whether each name of a schema stays off the page. */
  readonly leftOut: (schema: Schema.Top, selection: Selection, names: ReadonlyArray<string>) => ReadonlyArray<boolean>
}

/** Here each list counts its own rows. The test expects one count for the whole form, as today's has. */
const counted = (blocks: ReadonlyArray<Block>): ReadonlyArray<Block> => {
  const numbers = new Map<string, number>()
  const named = (path: string) =>
    segments(path).map((key, depth, keys) => {
      const number = numbers.get(keys.slice(0, depth + 1).join("."))
      return number === undefined ? key : `#${number}`
    }).join(".")
  const visit = (block: Block): Block => {
    const path = named(block.path)
    if (block.type === "section") return { ...block, path, blocks: block.blocks.map(visit) }
    if (block.type !== "list") return { ...block, path }
    for (const row of block.rows) numbers.set(row.path, numbers.size)
    const rows = block.rows.map((row) => ({ ...row, path: named(row.path), blocks: row.blocks.map(visit) }))
    return { ...block, path, rows }
  }
  return blocks.map(visit)
}

const { blocksOf, leftOut }: Subject = {
  blocksOf: ({ ast }, { drawn = [], initial, ...options } = {}) =>
    counted(outline(ast, begin(start(ast, initial)), { drawable: isDrawable, ...options, drawn: new Set(drawn) })),
  leftOut: ({ ast }, selection, names) =>
    names.map((name) => leavesOut(selection)(name, placesAt(ast, name, undefined)[0] ?? assert.fail(name)))
}

const draws = (schema: Schema.Top, expected: string, options?: Options) =>
  assert.strictEqual(brief(blocksOf(schema, options)), expected)

const { String: Text, Finite } = Schema

const Cat = Schema.TaggedStruct("Cat", { lives: Finite })
const Dog = Schema.TaggedStruct("Dog", { breed: Text })
const Pet = Schema.Union([Cat, Dog])
const dog = { _tag: "Dog", breed: "Pug" }

const Address = Schema.Struct({
  a: Text,
  address: Schema.Struct({ street: Text, geo: Schema.Struct({ lat: Finite }), zip: Text }),
  z: Text
})

interface Person {
  readonly name: string
  readonly parent: Person | null
}
const Person = Schema.Struct({
  name: Text,
  parent: Schema.NullOr(Schema.suspend((): Schema.Codec<Person> => Person))
})

interface Comment {
  readonly text: string
  readonly replies: ReadonlyArray<Comment>
}
const Comment = Schema.Struct({
  text: Text,
  replies: Schema.Array(Schema.suspend((): Schema.Codec<Comment> => Comment))
})

interface Thread {
  readonly text: string
  readonly replies: readonly [Thread, ...ReadonlyArray<Thread>]
}
const Thread = Schema.Struct({
  text: Text,
  replies: Schema.NonEmptyArray(Schema.suspend((): Schema.Codec<Thread> => Thread))
})

interface Grid {
  readonly text: string
  readonly cells: ReadonlyArray<ReadonlyArray<Grid>>
}
const Grid = Schema.Struct({
  text: Text,
  cells: Schema.Array(Schema.Array(Schema.suspend((): Schema.Codec<Grid> => Grid)))
})

interface A {
  readonly b: { readonly x: string; readonly a: A | null }
}
const A = Schema.Struct({
  b: Schema.Struct({ x: Text, a: Schema.NullOr(Schema.suspend((): Schema.Codec<A> => A)) })
})

type Expr = { readonly _tag: "Num"; readonly n: number } | { readonly _tag: "Add"; readonly left: Expr }
const Expr = Schema.Union([
  Schema.TaggedStruct("Num", { n: Finite }),
  Schema.TaggedStruct("Add", { left: Schema.suspend((): Schema.Codec<Expr> => Expr) })
])

describe("outline", () => {
  it("draws the fields of the root in the order of the schema", () => {
    draws(Schema.Struct({ a: Text, b: Finite }), "a b")
  })

  it("draws a section as its own fields, followed by what it holds", () => {
    draws(Address, "a address(address.street address.zip) address.geo(address.geo.lat) z")
  })

  it("draws only what is picked", () => {
    draws(Address, "address(address.street address.zip) address.geo(address.geo.lat)", { pick: ["address"] })
    draws(Address, "address(address.zip)", { pick: ["address.zip"] })
  })

  it("lets omit win over pick", () => {
    draws(Address, "address(address.street) address.geo(address.geo.lat)", {
      pick: ["address"],
      omit: ["address.zip"]
    })
  })

  it("orders the root, and in a section the fields and the nested sections apart", () => {
    draws(Address, "z a address(address.zip address.street) address.geo(address.geo.lat)", {
      order: ["z", "address.zip", "address.geo"]
    })
  })

  it("doesn't draw a section without fields of its own", () => {
    draws(Address, "a address.geo(address.geo.lat) z", { omit: ["address.street", "address.zip"] })
    draws(Schema.Struct({ box: Schema.Struct({ meta: Schema.Unknown }) }), "!box.meta")
  })

  it("draws an optional struct only once it is there", () => {
    const schema = Schema.Struct({ address: Schema.NullOr(Schema.Struct({ street: Text })) })
    draws(schema, "+address", { initial: { address: null } })
    const blocks = blocksOf(schema, { initial: { address: { street: "" } } })
    assert.strictEqual(brief(blocks), "address(address.street)")
    assert.containSubset(blocks, [{ type: "section", optional: true }])
    assert.containSubset(blocksOf(Address, { pick: ["address.zip"] }), [{ type: "section", optional: false }])
  })

  it("draws a struct with a decoding default as one that is always there", () => {
    const Street = Schema.Struct({ street: Text })
    const given = Effect.succeed({ street: "Via Roma" })
    const always = [
      Street.pipe(Schema.withDecodingDefaultKey(given)),
      Street.pipe(Schema.withDecodingDefault(given))
    ]
    for (const address of always) {
      assert.containSubset(blocksOf(Schema.Struct({ address })), [{ type: "section", optional: false }])
    }
    const omitted = { encodingStrategy: "omit" } as const
    for (const address of [
      Street.pipe(Schema.withDecodingDefaultKey(given, omitted)),
      Street.pipe(Schema.withDecodingDefault(given, omitted))
    ]) {
      assert.containSubset(blocksOf(Schema.Struct({ address })), [{ type: "section", optional: false }])
    }
    draws(Schema.Struct({ address: Schema.OptionFromOptionalKey(Street) }), "+address")
    draws(Schema.Struct({ address: Schema.OptionFromOptional(Street) }), "+address")
    draws(Schema.Struct({ address: Schema.OptionFromOptionalNullOr(Street) }), "+address")
    const maybe = [
      Schema.NullOr(Street).pipe(Schema.withDecodingDefaultKey(given)),
      Schema.NullOr(Street).pipe(Schema.withDecodingDefault(given)),
      Schema.optionalKey(Street).pipe(Schema.withConstructorDefault(given))
    ]
    for (const address of maybe) {
      assert.containSubset(blocksOf(Schema.Struct({ address })), [{ type: "section", optional: true }])
    }
  })

  it("keeps an optional section without fields of its own", () => {
    draws(
      Schema.Struct({ place: Schema.optionalKey(Schema.Struct({ geo: Schema.Struct({ lat: Finite }) })) }),
      "place() place.geo(place.geo.lat)",
      { initial: { place: { geo: { lat: 1 } } } }
    )
  })

  it("keeps in a row the order of the schema", () => {
    const people = Schema.Array(Schema.Struct({ name: Text, geo: Schema.Struct({ lat: Finite }), note: Text }))
    draws(
      Schema.Struct({ people }),
      "people[#0(people.#0.name people.#0.geo(people.#0.geo.lat) people.#0.note)]",
      { initial: { people: [{}] } }
    )
  })

  it("picks and orders the fields of each row, and leaves the rows in place", () => {
    draws(
      Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Text, age: Finite, note: Text })) }),
      "people[#0(people.#0.note people.#0.name) #1(people.#1.note people.#1.name)]",
      { initial: { people: [{}, {}] }, pick: ["people.name", "people.note"], order: ["people.note"] }
    )
  })

  it("names a block without its rows", () => {
    const schema = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Text })) })
    assert.deepStrictEqual(blocksOf(schema, { initial: { people: [{}] } }), [{
      type: "list",
      name: "people",
      path: "people",
      rows: [{
        path: "people.#0",
        index: 0,
        plain: false,
        blocks: [{ type: "field", name: "people.name", path: "people.#0.name" }]
      }]
    }])
  })

  it("draws a list of plain values", () => {
    const schema = Schema.Struct({ links: Schema.Array(Text) })
    const blocks = blocksOf(schema, { initial: { links: [""] } })
    assert.strictEqual(brief(blocks), "links[#0(links.#0)]")
    assert.containSubset(blocks, [{ rows: [{ plain: true }] }])
    draws(schema, "links[]")
  })

  it("draws a list in a list", () => {
    draws(Schema.Struct({ grid: Schema.Array(Schema.Array(Text)) }), "grid[#0(grid.#0[#1(grid.#0.#1)])]", {
      initial: { grid: [["a"]] }
    })
  })

  it("draws a list one input can edit as a field", () => {
    draws(Schema.Struct({ colors: Schema.Array(Schema.Literals(["red", "blue"])) }), "colors")
  })

  it("puts such a list among the fields of its section, and any other after it", () => {
    const Box = Schema.Struct({
      links: Schema.Array(Text),
      colors: Schema.Array(Schema.Literals(["red", "blue"])),
      name: Text
    })
    draws(Schema.Struct({ box: Box }), "box(box.colors box.name) box.links[]")
  })

  it("puts a custom or undrawn block where its node would go", () => {
    const Box = Schema.Struct({
      geo: Schema.Struct({ lat: Finite }),
      pair: Schema.Tuple([Text]),
      meta: Schema.Unknown,
      score: Finite,
      name: Text
    })
    draws(Schema.Struct({ box: Box }), "box(!box.meta *box.score box.name) *box.geo !box.pair", {
      drawn: ["box.geo", "box.score"]
    })
  })

  it("draws the tag of a union, then the fields of its branch", () => {
    const schema = Schema.Struct({ pet: Schema.NullOr(Pet) })
    draws(schema, "tag pet._tag", { initial: { pet: null } })
    draws(schema, "tag pet._tag pet.breed", { initial: { pet: dog } })
  })

  it("treats the tag of a union as a field", () => {
    const schema = Schema.Struct({ pet: Schema.NullOr(Pet) })
    const initial = { pet: dog }
    draws(schema, "pet.breed", { initial, omit: ["pet._tag"] })
    draws(schema, "pet.breed", { initial, pick: ["pet.breed"] })
    draws(schema, "*pet._tag pet.breed", { initial, drawn: ["pet._tag"] })
  })

  it("draws a union at the root, and in a row", () => {
    const stops = Schema.Struct({ stops: Schema.Array(Pet) })
    draws(Pet, "tag _tag lives", { initial: { _tag: "Cat" } })
    draws(Pet, "lives", { initial: { _tag: "Cat" }, omit: ["_tag"] })
    draws(stops, "stops[#0(tag stops.#0._tag stops.#0.breed)]", { initial: { stops: [dog] } })
    draws(stops, "stops[#0(stops.#0.breed)]", { initial: { stops: [dog] }, omit: ["stops._tag"] })
  })

  it("keeps in a branch the order of the schema", () => {
    const Owned = Schema.TaggedStruct("Dog", { breed: Text, owner: Schema.Struct({ name: Text }), age: Finite })
    draws(
      Schema.Struct({ pet: Schema.Union([Cat, Owned]) }),
      "tag pet._tag pet.breed pet.owner(pet.owner.name) pet.age",
      { initial: { pet: { _tag: "Dog" } } }
    )
  })

  it("doesn't draw the tag of a struct outside a union", () => {
    draws(Schema.Struct({ only: Schema.TaggedStruct("Only", { x: Text }) }), "only(only.x)")
  })

  const odd = {
    record: Schema.Record(Text, Text),
    unknown: Schema.Unknown,
    date: Schema.Date,
    tuple: Schema.Tuple([Text, Finite]),
    list: Schema.TupleWithRest(Schema.Tuple([Text]), [Finite]),
    choices: Schema.TupleWithRest(Schema.Tuple([Finite]), [Schema.Literals(["x", "y"])]),
    lists: Schema.Array(Schema.TupleWithRest(Schema.Tuple([Finite]), [Schema.Literals(["x", "y"])])),
    half: Schema.Union([Cat, Schema.Struct({ b: Text })]),
    twice: Schema.Union([Cat, Schema.TaggedStruct("Cat", { b: Text })]),
    untagged: Schema.Union([Schema.Struct({ x: Text }), Schema.Struct({ y: Text })]),
    mixed: Schema.Union([Text, Cat]),
    records: Schema.Array(Schema.Record(Text, Text))
  }

  it.each(Object.entries(odd))("leaves %s undrawn, unless it is drawn by hand", (_, field) => {
    draws(Schema.Struct({ field }), "!field")
    draws(Schema.Struct({ field }), "*field", { drawn: ["field"] })
  })

  it("draws a non-empty array as any other list", () => {
    const numbers = Schema.NonEmptyArray(Schema.FiniteFromString)
    const rows = Schema.NonEmptyArray(Schema.Struct({ x: Text }))
    const given = Schema.withDecodingDefault(Effect.succeed(["1"] as const))
    draws(Schema.Struct({ list: numbers }), "list[]")
    draws(Schema.Struct({ list: numbers.pipe(given) }), "list[#0(list.#0)]")
    draws(Schema.Struct({ list: Schema.NullOr(rows) }), "list[#0(list.#0.x)]", { initial: { list: [{}] } })
    draws(Schema.Struct({ list: Schema.NonEmptyArray(Schema.Literals(["x", "y"])) }), "list")
  })

  it("picks what is around a picked field only on a branch that holds it", () => {
    const City = Schema.Struct({ city: Text })
    const others = { text: Text, list: Schema.Array(Text), struct: Schema.NullOr(Schema.Struct({ zip: Text })) }
    const pick = ["pet._tag", "pet.contact.city"]
    for (const contact of Object.values(others)) {
      const schema = Schema.Struct({
        pet: Schema.Union([
          Schema.TaggedStruct("Cat", { contact: Schema.Array(City) }),
          Schema.TaggedStruct("Dog", { contact })
        ])
      })
      draws(schema, "tag pet._tag", { pick, initial: { pet: { _tag: "Dog" } } })
      draws(schema, "tag pet._tag pet.contact[]", { pick, initial: { pet: { _tag: "Cat" } } })
    }
  })

  it("doesn't draw a struct inside itself", () => {
    const initial = { name: "Ada", parent: { name: "Bob", parent: null } }
    draws(Person, "name", { initial })
    draws(Person, "name *parent", { initial, drawn: ["parent"] })
  })

  it("doesn't draw a list of the struct around it, and marks it when it is required", () => {
    draws(Comment, "text", { initial: { replies: [{}] } })
    draws(Grid, "text", { initial: { cells: [[{}]] } })
    draws(Thread, "text !replies")
  })

  it("stops at two structs that hold each other", () => {
    draws(A, "b(b.x)", { initial: { b: { a: { b: {} } } } })
  })

  it("leaves out a union when one of its branches closes the circle", () => {
    draws(Expr, "tag _tag !left", { initial: { _tag: "Add" } })
  })

  it("draws the same struct twice side by side", () => {
    const Place = Schema.Struct({ street: Text })
    draws(Schema.Struct({ billing: Place, shipping: Place }), "billing(billing.street) shipping(shipping.street)")
  })

  it("doesn't bring back with draw a field that is left out", () => {
    draws(Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Text })) }), "people[#0()]", {
      initial: { people: [{}] },
      omit: ["people.name"],
      drawn: ["people.name"]
    })
  })
})

describe("leavesOut", () => {
  const Inner = Schema.Struct({ b: Schema.Struct({ c: Text }), d: Text })
  const schema = Schema.Struct({
    a: Inner,
    e: Text,
    rows: Schema.Array(Inner),
    address: Schema.Struct({ id: Text }),
    addressee: Text
  })
  const left = (selection: Selection, names: ReadonlyArray<string>) => leftOut(schema, selection, names)

  it("covers what a name holds", () => {
    assert.deepStrictEqual(left({ omit: ["address"] }, ["address", "address.id", "addressee"]), [true, true, false])
  })

  it("keeps what is picked, inside it and around it", () => {
    assert.deepStrictEqual(
      left({ pick: ["a.b", "rows.d"] }, ["a", "a.b", "a.b.c", "a.d", "e", "rows"]),
      [false, false, false, true, true, false]
    )
  })
})
