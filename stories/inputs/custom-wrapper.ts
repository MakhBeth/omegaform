import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.init({
  // Draws every field of every form made here: the box is the field, not a form.
  wrapper: (h, { error, errorId, hint, hintId, id, label, labelId, optional, tip, tipId }, control) =>
    h.section(
      h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`),
      hint === undefined ? null : h.p.attr("id", hintId).children(hint),
      // Without the key, the control loses the focus when the hint or the error comes and goes.
      h.div.key("control").children(control),
      error === undefined ? null : h.p.attrs({ id: errorId, class: "error" }).children(error),
      tip === undefined ? null : h.p.attrs({ id: tipId, class: "tip" }).children(tip)
    )
})

const Address = Schema.Struct({
  street: Schema.NonEmptyString,
  city: Schema.NonEmptyString
})

const AddressForm = form.make("AddressForm", Address)

const Message = UiSchema.TaggedEnum({ Saved: { city: Schema.String } })

export const AddressPage = Html.component({ name: "AddressPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { city }) => city,
  view: (h, saved) =>
    AddressForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ city: value.city }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          AddressForm.Input(h, "street", { hint: "With the house number", tip: "Add the floor if the bell has no name." }),
          AddressForm.Input(h, "city"),
          AddressForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
