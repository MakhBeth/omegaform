import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  phone: Schema.NonEmptyString
}).annotate({ title: "Contact" })

const Payment = Schema.Union([
  Schema.TaggedStruct("Card", { holder: Schema.NonEmptyString }),
  Schema.TaggedStruct("Transfer", { iban: Schema.NonEmptyString.annotate({ title: "IBAN" }) })
])

const Address = Schema.Struct({
  street: Schema.NonEmptyString,
  city: Schema.NonEmptyString
})

const Supplier = Schema.Struct({
  id: Schema.String,
  name: Schema.NonEmptyString,
  status: Schema.Literals(["Active", "On hold"]),
  contacts: Schema.Array(Contact).check(Schema.isMinLength(1)),
  payment: Payment,
  address: Schema.NullOr(Address),
  notes: Schema.String
})

const SupplierForm = OmegaForm.init().make("SupplierForm", Supplier)

const Message = UiSchema.TaggedEnum({ Saved: { value: Schema.Unknown } })

export const SupplierPage = Html.component({ name: "SupplierPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { value }) => JSON.stringify(value),
  view: (h, saved) =>
    SupplierForm.Form(h, {
      props: { initial: { id: "42", name: "Rossi", contacts: [{ name: "Ada", phone: "555 0100" }] } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          SupplierForm.AutoGen(h, {
            omit: ["id"],
            draw: { notes: (path) => SupplierForm.Input(h, path, { kind: "textarea" }) }
          }),
          SupplierForm.Errors(h),
          submit(h.button).children("Save"),
          SupplierForm.Status(h),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
