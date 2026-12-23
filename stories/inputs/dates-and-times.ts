import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Booking = Schema.Struct({
  birthday: Schema.DateFromString,
  checkOut: Schema.NullOr(
    Schema.DateFromString.check(Schema.isGreaterThanOrEqualToDate(new Date("2027-01-01")))
  ),
  arrival: Schema.NonEmptyString
})

const form = OmegaForm.init()

const BookingForm = form.make("BookingForm", Booking)

const Message = UiSchema.TaggedEnum({ Saved: { birthday: Schema.Date, arrival: Schema.String } })

// A date is midnight in UTC: in another time zone it may be the day before.
const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })

export const DatesPage = Html.component({ name: "DatesPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { arrival, birthday }) => `Saved. Born on ${day.format(birthday)}, arriving at ${arrival}`,
  view: (h, saved) =>
    BookingForm.Form(h, {
      onEmit: {
        Submitted: ({ value: { arrival, birthday } }) => Message.Saved({ arrival, birthday })
      },
      view: ({ root, submit }) =>
        root(h.form).children(
          BookingForm.Input(h, "birthday", { hint: "For example, 27 3 1985", attrs: { autocomplete: "bday" } }),
          BookingForm.Input(h, "checkOut", { label: "Check-out", hint: "From 1 January 2027" }),
          BookingForm.Input(h, "arrival", {
            kind: "time",
            label: "Arrival time",
            hint: "For example, 14:30 or 2:30pm"
          }),
          BookingForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(saved)
        )
    })
})
