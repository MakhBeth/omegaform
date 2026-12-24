import { Match, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Delivery = Schema.Union([
  Schema.TaggedStruct("Pickup", { email: Schema.NonEmptyString, address: Schema.NonEmptyString }),
  Schema.TaggedStruct("Home", {
    email: Schema.NonEmptyString,
    address: Schema.Struct({ street: Schema.NonEmptyString, city: Schema.NonEmptyString })
  })
])

const Pet = Schema.Union([
  Schema.TaggedStruct("Cat", { lives: Schema.Int }),
  Schema.TaggedStruct("Dog", { breed: Schema.NonEmptyString })
])

const Owner = Schema.Struct({ pet: Schema.NullOr(Pet) })

const Payment = Schema.Union([
  Schema.Struct({ method: Schema.Literal("card"), holder: Schema.NonEmptyString }),
  Schema.Struct({ method: Schema.Literal("transfer"), iban: Schema.NonEmptyString })
])

const form = OmegaForm.init()
const DeliveryForm = form.make("DeliveryForm", Delivery)
const OwnerForm = form.make("OwnerForm", Owner)
const PaymentForm = form.make("PaymentForm", Payment)

const Message = UiSchema.TaggedEnum({ Saved: { value: Schema.Unknown } })

const page = { model: Schema.String, message: Message } as const
const base = {
  init: () => "",
  update: (_: { readonly model: string }, { value }: typeof Message.Type) => JSON.stringify(value)
} as const

export const OwnerPage = Html.component({ name: "OwnerPage", ...page }).make({
  ...base,
  view: (h, saved) =>
    OwnerForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit, tag }) =>
        root(h.form).children(
          OwnerForm.Input(h, "pet._tag", { label: "Pet" }),
          Match.value(tag("pet")).pipe(
            Match.tag("Cat", () => OwnerForm.Input(h, "pet.lives", { label: "Lives left" })),
            Match.tag("Dog", () => OwnerForm.Input(h, "pet.breed")),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          h.p(h.code(`tag("pet") is ${JSON.stringify(tag("pet"))}`)),
          OwnerForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})

export const DeliveryPage = Html.component({ name: "DeliveryPage", ...page }).make({
  ...base,
  view: (h, saved) =>
    DeliveryForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit, tag }) =>
        root(h.form).children(
          DeliveryForm.Input(h, "_tag", { label: "Delivery" }),
          Match.value(tag()).pipe(
            Match.tag("Pickup", () => [
              DeliveryForm.Input(h, "email"),
              DeliveryForm.Input(h, "address", { label: "Shop" })
            ]),
            Match.tag("Home", () => [
              DeliveryForm.Input(h, "email"),
              DeliveryForm.Input(h, "address.street"),
              DeliveryForm.Input(h, "address.city")
            ]),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          DeliveryForm.Errors(h),
          submit(h.button).children("Order"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})

export const PaymentPage = Html.component({ name: "PaymentPage", ...page }).make({
  ...base,
  view: (h, saved) =>
    PaymentForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit, values }) =>
        root(h.form).children(
          PaymentForm.Input(h, "method"),
          values.method === "card" ? PaymentForm.Input(h, "holder", { label: "Name on the card" }) : null,
          values.method === "transfer" ? PaymentForm.Input(h, "iban", { label: "IBAN" }) : null,
          PaymentForm.Errors(h),
          submit(h.button).children("Pay"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
