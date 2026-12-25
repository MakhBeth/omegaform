import { Schema } from "effect"
import { type Component, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import "./columns.css"

const Address = Schema.Struct({ street: Schema.NonEmptyString, city: Schema.NonEmptyString })

const Customer = Schema.Struct({
  name: Schema.NonEmptyString,
  notes: Schema.String,
  address: Address,
  people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, role: Schema.NonEmptyString }))
})

const customer = {
  name: "Rossi",
  notes: "Closed on Monday",
  address: { street: "Via Roma 1", city: "Turin" },
  people: [{ name: "Ada", role: "Buyer" }]
}

const Product = Schema.Struct({
  name: Schema.NonEmptyString,
  size: Schema.Literals(["Small", "Large"]),
  onSale: Schema.Boolean,
  links: Schema.Array(Schema.NonEmptyString),
  stock: Schema.Struct({
    shelf: Schema.NonEmptyString,
    supplier: Schema.Struct({ city: Schema.NonEmptyString }),
    quantity: Schema.Int
  }),
  imported: Schema.Record(Schema.String, Schema.String)
})

const Order = Schema.Struct({ code: Schema.NonEmptyString, address: Schema.NullOr(Address) })

const Ticket = Schema.Struct({ id: Schema.String, title: Schema.NonEmptyString })

interface Person {
  readonly name: string
  readonly manager: Person | null
}
const Person = Schema.Struct({
  name: Schema.NonEmptyString,
  manager: Schema.NullOr(Schema.suspend((): Schema.Codec<Person> => Person))
})

const form = OmegaForm.init()
const Message = UiSchema.TaggedEnum({ Saved: { value: Schema.Unknown } })

const make = <T, E>(name: string, schema: Schema.Codec<T, E>) => form.make(name, schema)
type Made<T, E> = ReturnType<typeof make<T, E>>

const pageOf = <T, E>(
  name: string,
  schema: Schema.Codec<T, E>,
  draw: (h: Html.H<typeof Message.Type>, form: Made<T, E>) => View.Content<
    typeof Message.Type,
    Component.Shared.Of<Made<T, E>["Form"]>
  >,
  initial?: NonNullable<Parameters<Made<T, E>["Form"]>[1]["props"]>["initial"]
) => {
  const made = make(name, schema)
  const { Errors, Form, Status } = made
  return Html.component({ name: `${name}Page`, model: Schema.String, message: Message }).make({
    init: () => "",
    update: (_, { value }) => JSON.stringify(value),
    view: (h, saved) =>
      Form(h, {
        props: { initial },
        onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(
            draw(h, made),
            Errors(h),
            submit(h.button).children("Save"),
            Status(h),
            saved === "" ? null : h.p(`Saved: ${saved}`)
          )
      })
  })
}

export const DrawnPage = pageOf("ProductForm", Product, (h, { AutoGen }) => AutoGen(h), { imported: { from: "csv" } })

export const PickPage = pageOf(
  "PickForm",
  Customer,
  (h, { AutoGen }) => AutoGen(h, { pick: ["name", "address.city"] }),
  customer
)

export const OmitPage = pageOf(
  "OmitForm",
  Customer,
  (h, { AutoGen }) => AutoGen(h, { omit: ["notes", "address", "people.role"] }),
  customer
)

export const OrderPage = pageOf(
  "OrderForm",
  Customer,
  (h, { AutoGen }) => AutoGen(h, { order: ["people", "people.role", "address.city"] }),
  customer
)

export const LabelMapPage = pageOf(
  "LabelMapForm",
  Customer,
  (h, { AutoGen }) =>
    AutoGen(h, { labelMap: { name: "Company", address: "Head office", people: "Team", "people.name": "Full name" } }),
  customer
)

export const DrawPage = pageOf(
  "DrawForm",
  Customer,
  (h, { AutoGen, Input }) =>
    AutoGen(h, {
      draw: {
        notes: (path) => Input(h, path, { kind: "textarea", hint: "Only we read them" }),
        address: () => h.p("To change the address, call us"),
        "people.role": (path) => Input(h, path, { label: "Job", tip: "As it is on the contract" })
      }
    }),
  customer
)

export const OptionalPage = pageOf("ParcelForm", Order, (h, { AutoGen }) => AutoGen(h))

export const LeftOutPage = pageOf("TicketForm", Ticket, (h, { AutoGen }) => AutoGen(h, { omit: ["id"] }), {
  title: "The door is stuck"
})

export const RecursionPage = pageOf("PersonForm", Person, (h, { AutoGen }) => AutoGen(h))

export const ColumnsPage = pageOf(
  "ColumnsForm",
  Customer,
  (h, { AutoGen }) =>
    h.div.attr("class", "columns").children(
      h.div(AutoGen(h, { pick: ["name", "notes"] })),
      h.div(AutoGen(h, { omit: ["name", "notes"] }))
    ),
  customer
)
