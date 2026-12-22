import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Booking = Schema.Struct({
  guests: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
  children: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  price: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  temperature: Schema.Finite,
  volume: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 }))
})

const isFiniteNumber = Schema.is(Schema.Finite)

const form = OmegaForm.init()

const BookingForm = form.make("BookingForm", Booking)

const Message = UiSchema.TaggedEnum({ Saved: { guests: Schema.Finite } })

export const NumbersPage = Html.component({ name: "NumbersPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { guests }) => `Saved for ${guests} guests`,
  view: (h, saved) =>
    BookingForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ guests: value.guests }) },
      view: ({ root, submit, values }) =>
        root(h.form).children(
          BookingForm.Input(h, "guests", { hint: "From 1 to 20" }),
          // A limit that depends on another field. It guides the keys and the buttons: the schema validates.
          BookingForm.Input(h, "children", {
            max: isFiniteNumber(values.guests) ? values.guests : undefined
          }),
          BookingForm.Input(h, "price", { step: 0.5 }),
          BookingForm.Input(h, "temperature"),
          BookingForm.Input(h, "volume", {
            kind: "range",
            tip: "Prefer a number input, or radio buttons for a few choices: a slider is hard to set to an exact value."
          }),
          BookingForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(saved)
        )
    })
})
