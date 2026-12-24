// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Match, Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const either = Schema.Union([Schema.String, Schema.Finite])
const Delivery = Schema.Union([
  Schema.TaggedStruct("Pickup", { address: Schema.String, code: Schema.String, either }),
  Schema.TaggedStruct("Home", { address: Schema.Struct({ street: Schema.String }), code: Schema.Finite, either })
])
const Order = Schema.Struct({
  name: Schema.String,
  delivery: Delivery,
  maybe: Schema.NullOr(Delivery),
  later: Schema.optionalKey(Delivery),
  stops: Schema.Array(Delivery),
  single: Schema.TaggedStruct("Only", { x: Schema.String }),
  wide: Schema.Union([
    Schema.Struct({ _tag: Schema.Literals(["A", "B"]), x: Schema.String }),
    Schema.Struct({ _tag: Schema.Literal("C"), x: Schema.String })
  ]),
  first: Schema.Union([
    Schema.Struct({ first: Schema.Literal("alpha"), field: Schema.String, same: Schema.String }),
    Schema.Struct({ first: Schema.Literal("beta"), field: Schema.Finite, same: Schema.String })
  ])
})

const form = OmegaForm.init()
const Orders = form.make("OrderForm", Order)
const Root = form.make("RootForm", Delivery)

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const base = { init: () => null, update: ($: { readonly model: null }) => $.model } as const

declare const index: number

export const Page = Html.component(page).make({
  ...base,
  view: (h) =>
    h.div(
      Orders.Input(h, "delivery.address"),
      Orders.Input(h, "delivery.address.street"),
      Orders.Input(h, "delivery.code"),
      Orders.Input(h, "maybe.address"),
      Orders.Input(h, "maybe.address.street"),
      Orders.Input(h, "later.address"),
      Orders.Input(h, "later.address.street"),
      Orders.Input(h, `stops.${index}.address`),
      Orders.Input(h, `stops.${index}.address.street`),
      Root.Input(h, "address"),
      Root.Input(h, "address.street"),
      // @ts-expect-error a union is no field
      Orders.Input(h, "delivery"),
      // @ts-expect-error text or a number in every branch
      Orders.Input(h, "delivery.either"),
      // @ts-expect-error in no branch
      Orders.Input(h, "delivery.nope"),
      Orders.Input(h, "first.same"),
      // @ts-expect-error without a `_tag` the form can't tell the branch
      Orders.Input(h, "first.field")
    )
})

export const Tags = Html.component(page).make({
  ...base,
  view: (h) =>
    Orders.Form(h, {
      onEmit: { Submitted: () => undefined },
      view: ({ tag }) =>
        h.div(
          Match.value(tag("delivery")).pipe(
            Match.tag("Pickup", () => "p"),
            Match.tag("Home", () => "h"),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          Match.value(tag(`stops.${index}`)).pipe(
            Match.tag("Pickup", () => "p"),
            Match.tag("Home", () => "h"),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          Match.value(tag("wide")).pipe(
            Match.tag("A", () => "a"),
            Match.tag("B", () => "b"),
            Match.tag("C", () => "c"),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          Match.value(tag("delivery")).pipe(
            Match.tag("Pickup", () => "p"),
            Match.when(null, () => null),
            // @ts-expect-error a branch forgotten
            Match.exhaustive
          ),
          Match.value(tag("maybe")).pipe(
            Match.tag("Pickup", () => "p"),
            Match.tag("Home", () => "h"),
            // @ts-expect-error `null` forgotten
            Match.exhaustive
          ),
          // @ts-expect-error a string
          tag("name")?._tag,
          // @ts-expect-error a struct with a tag, but no branches
          tag("single")?._tag,
          // @ts-expect-error told apart by another field
          tag("first")?._tag,
          // @ts-expect-error the root has no branches
          tag()?._tag
        )
    })
})

const People = Schema.Struct({
  name: Schema.String,
  pair: Schema.Tuple([Schema.String, Schema.String]),
  maybe: Schema.NullOr(Schema.Array(Schema.String)),
  people: Schema.Array(Schema.Struct({
    name: Schema.String,
    phones: Schema.Array(Schema.Struct({ number: Schema.String }))
  }))
})
const Team = form.make("TeamForm", People)

export const Rows = Html.component(page).make({
  ...base,
  view: (h) =>
    Team.Form(h, {
      onEmit: { Submitted: () => undefined },
      view: ({ array }) =>
        h.div(
          array("maybe").rows.map((row) => Team.Input(h, row.path)),
          array("people").rows.map((row) =>
            row.root(h.fieldset).children(
              Team.Input(h, `${row.path}.name`),
              // @ts-expect-error no such field in a row
              Team.Input(h, `${row.path}.nope`),
              array(`${row.path}.phones`).rows.map((phone) => Team.Input(h, `${phone.path}.number`))
            )
          ),
          // @ts-expect-error a string
          array("name").add(h.button),
          // @ts-expect-error a tuple, whose length is fixed
          array("pair").add(h.button),
          // @ts-expect-error a row, not a list
          array("people.0").add(h.button)
        )
    })
})

const OneBranch = form.make(
  "OneBranchForm",
  Schema.Struct({
    pet: Schema.Union([
      Schema.TaggedStruct("Cat", {
        xs: Schema.Array(Schema.Struct({ name: Schema.String })),
        kind: Delivery,
        single: Schema.TaggedStruct("Card", {})
      }),
      Schema.TaggedStruct("Dog", { xs: Schema.String, kind: Schema.String, single: Schema.TaggedStruct("Cash", {}) })
    ])
  })
)

export const ListInOneBranch = Html.component(page).make({
  ...base,
  view: (h) =>
    OneBranch.Form(h, {
      onEmit: { Submitted: () => undefined },
      view: ({ array, tag }) =>
        h.div(
          tag("pet.kind")?._tag,
          // @ts-expect-error one struct in each branch, with nothing to choose
          tag("pet.single")?._tag,
          array("pet.xs").rows.map((row) => OneBranch.Input(h, `${row.path}.name`)),
          // @ts-expect-error a union, not a list
          array("pet").add(h.button)
        )
    })
})
