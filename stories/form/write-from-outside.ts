import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Address = Schema.Struct({
  postcode: Schema.NonEmptyString,
  city: Schema.NonEmptyString
})

const cities = new Map([["00184", "Roma"], ["20121", "Milano"]])

export class FindCity extends Command.Service<FindCity>()("FindCity", {
  args: { postcode: Schema.String },
  success: Schema.UndefinedOr(Schema.String),
  // A new postcode stops the lookup of the one before.
  mode: "switch"
}) {
  static readonly layer = this.toLayer(({ postcode }) =>
    Effect.succeed(cities.get(postcode)).pipe(Effect.delay("1 second"))
  )
}

const AddressForm = OmegaForm.make("AddressForm", Address)

const LookupMessage = UiSchema.TaggedEnum({
  ChangedPostcode: { postcode: Schema.String },
  WentClean: {},
  FoundCity: { city: Schema.UndefinedOr(Schema.String) }
})

const CityLookup = Html.component({
  name: "CityLookup",
  props: Schema.Struct({ postcode: Schema.String, city: Schema.String, dirty: Schema.Boolean }),
  model: Schema.String,
  message: LookupMessage
}).make({
  init: () => "",
  onPropsChange: (now, before) => {
    // After a reset the postcode changes too, and the starting city has to stay.
    if (!now.dirty) return before.dirty ? LookupMessage.WentClean() : undefined
    return now.postcode === before.postcode ? undefined : LookupMessage.ChangedPostcode({ postcode: now.postcode })
  },
  update: {
    ChangedPostcode: ($, { postcode }) =>
      $.run(FindCity.make({ postcode }).pipe(Command.map((city) => LookupMessage.FoundCity({ city })))),
    WentClean: ($) => $.run(Command.interrupt(FindCity)),
    FoundCity: ($, { city }) =>
      city === undefined ? $.model : $.set(city).send(AddressForm.Form, AddressForm.write("city", city))
  },
  // Once people change the city, the message is no longer true.
  view: (h, found) =>
    h.p.attr("role", "status").children(found !== "" && found === h.props.city ? `City set to ${found}` : "")
})

const OfficeMessage = UiSchema.TaggedEnum({ ClickedOffice: {} })

const OfficeButton = Html.component({ name: "OfficeButton", model: Schema.Null, message: OfficeMessage }).make({
  init: () => null,
  update: ($) => $.send(AddressForm.Form, AddressForm.write("city", "Torino")),
  view: (h) => h.button.attrs({ type: "button", class: "secondary" }).on("click", OfficeMessage.ClickedOffice()).children("Use the office city")
})

const Message = UiSchema.TaggedEnum({ Sent: { city: Schema.String } })

export const AddressPage = Html.component({ name: "AddressPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { city }) => city,
  view: (h, sent) =>
    AddressForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ city: value.city }) },
      view: ({ isDirty, reset, root, submit, values }) =>
        h.div(
          h.header.attr("class", "page-header").children(h.p("Delivery"), OfficeButton(h, {})),
          root(h.form).children(
            AddressForm.Input(h, "postcode", { hint: "Try 00184 or 20121" }),
            CityLookup(h, { props: { postcode: values.postcode ?? "", city: values.city ?? "", dirty: isDirty } }),
            AddressForm.Input(h, "city"),
            AddressForm.Errors(h),
            submit(h.button).children("Send"),
            reset(h.button.attr("class", "secondary")).children("Reset"),
            sent === "" ? null : h.p(`Sent to ${sent}`)
          )
        )
    })
})
