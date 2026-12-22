import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const countries = [
  { value: "AT", label: "Austria" },
  { value: "BE", label: "Belgium" },
  { value: "BG", label: "Bulgaria" },
  { value: "HR", label: "Croatia" },
  { value: "CY", label: "Cyprus" },
  { value: "CZ", label: "Czechia" },
  { value: "DK", label: "Denmark" },
  { value: "EE", label: "Estonia" },
  { value: "FI", label: "Finland" },
  { value: "FR", label: "France" },
  { value: "DE", label: "Germany" },
  { value: "GR", label: "Greece" },
  { value: "HU", label: "Hungary" },
  { value: "IE", label: "Ireland" },
  { value: "IT", label: "Italy" },
  { value: "LV", label: "Latvia" },
  { value: "LT", label: "Lithuania" },
  { value: "LU", label: "Luxembourg" },
  { value: "MT", label: "Malta" },
  { value: "NL", label: "Netherlands" },
  { value: "PL", label: "Poland" },
  { value: "PT", label: "Portugal" },
  { value: "RO", label: "Romania" },
  { value: "SK", label: "Slovakia" },
  { value: "SI", label: "Slovenia" },
  { value: "ES", label: "Spain" },
  { value: "SE", label: "Sweden" }
] as const

const Country = Schema.Literals(countries.map(({ value }) => value))

const Trip = Schema.Struct({
  visa: Schema.Literals([true, false]),
  room: Schema.Literals(["Single", "Double", "Suite"]),
  meals: Schema.NullOr(Schema.Literals(["Breakfast", "Half board", "Full board"])),
  extras: Schema.Array(Schema.Literals(["Parking", "Spa", "Late checkout"])),
  days: Schema.Array(
    Schema.Literals(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])
  ),
  country: Country,
  visited: Schema.Array(Country),
  newsletter: Schema.Boolean
})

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
          TripForm.Input(h, "visa", { label: "Do you need a visa?" }),
          TripForm.Input(h, "room"),
          TripForm.Input(h, "meals"),
          TripForm.Input(h, "extras"),
          TripForm.Input(h, "days", { kind: "multiple", hint: "The days you can leave" }),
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
