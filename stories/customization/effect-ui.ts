import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { calendar } from "./calendar-input.ts"

const form = OmegaForm.extend({ inputs: { calendar } })
const Appointment = form.make("Appointment", Schema.Struct({ visit: Schema.DateFromString }))

const Message = UiSchema.TaggedEnum({ Booked: { visit: Schema.Date } })
const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })

export const AppointmentPage = Html.component({
  name: "AppointmentPage",
  model: Schema.String,
  message: Message
}).make({
  init: () => "",
  update: (_, { visit }) => day.format(visit),
  view: (h, booked) =>
    Appointment.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Booked(value) },
      view: ({ root, submit }) =>
        root(h.form).children(
          Appointment.Input(h, "visit", { kind: "calendar", label: "Date of visit" }),
          Appointment.Errors(h),
          submit(h.button).children("Book visit"),
          booked === "" ? null : h.p.attr("role", "status").children(`Visit booked for ${booked}`)
        )
    })
})
