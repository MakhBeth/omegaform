import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Country = Schema.Literals(["IT", "DE", "FR", "GR", "ES"])

const Trip = Schema.Struct({
  visa: Schema.Literals([true, false]),
  room: Schema.Literals(["Single", "Double", "Suite"]),
  meals: Schema.NullOr(Schema.Literals(["Breakfast", "Half board", "Full board"])),
  days: Schema.Array(Schema.Literals(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])),
  country: Country,
  visited: Schema.Array(Country),
  newsletter: Schema.Boolean
})

const countries = [
  { value: "FR", label: "France" },
  { value: "DE", label: "Germany" },
  { value: "GR", label: "Greece" },
  { value: "IT", label: "Italy" },
  { value: "ES", label: "Spain" }
] as const

const TripForm = OmegaForm.init().make("TripForm", Trip)

const Message = UiSchema.TaggedEnum({ Saved: { country: Schema.String } })

export const ChoicesPage = Html.component({ name: "ChoicesPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { country }) => `Saved a trip to ${country}`,
  view: (h, saved) =>
    TripForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ country: value.country }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          TripForm.Input(h, "visa", { kind: "radio", label: "Do you need a visa?" }),
          TripForm.Input(h, "room", { kind: "radio" }),
          TripForm.Input(h, "meals"),
          TripForm.Input(h, "days", { hint: "The days you can leave" }),
          TripForm.Input(h, "country", { kind: "autocomplete", options: countries }),
          TripForm.Input(h, "visited", {
            kind: "autocompletemultiple",
            label: "Countries you have visited",
            options: countries
          }),
          TripForm.Input(h, "newsletter", { label: "Send me offers by email" }),
          TripForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(saved)
        )
    })
})
