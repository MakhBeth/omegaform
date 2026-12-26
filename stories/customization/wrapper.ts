import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.extend({
  // Draws every field of every form made here: the box is the field, not a form.
  wrapper: (h, { error, errorId, hint, hintId, id, label, labelBeside, labelId, optional, tip, tipId }, control) => {
    const name = h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : ` (${optional})`)
    return h.section(
      labelBeside ? null : name,
      hint === undefined ? null : h.p.attr("id", hintId).children(hint),
      control,
      labelBeside ? name : null,
      error === undefined ? null : h.p.attrs({ id: errorId, class: "error" }).children(error),
      tip === undefined ? null : h.p.attrs({ id: tipId, class: "tip" }).children(tip)
    )
  }
})

const Address = Schema.Struct({
  street: Schema.NonEmptyString,
  city: Schema.NonEmptyString,
  main: Schema.Boolean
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
          AddressForm.Input(h, "main", { label: "My main address" }),
          AddressForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
