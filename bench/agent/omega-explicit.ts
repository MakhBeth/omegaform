import { Match, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const SupplierForm = OmegaForm.init().make("SupplierForm", Supplier, {
  save: (supplier) => SaveSupplier.make({ supplier })
})

const Message = UiSchema.TaggedEnum({ Saved: { summary: Schema.String } })

export const SupplierPage = Html.component({ name: "SupplierPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { summary }) => summary,
  view: (h, saved) =>
    SupplierForm.Form(h, {
      props: { initial: initialSupplier },
      onEmit: { Submitted: ({ value }) => Message.Saved({ summary: value }) },
      view: ({ array, root, submit, tag }) => {
        const contacts = array("contacts")
        return root(h.form).children(
          SupplierForm.Input(h, "name"),
          SupplierForm.Input(h, "email"),
          SupplierForm.Input(h, "tier"),
          contacts.rows.map((contact) =>
            contact.root(h.fieldset).children(
              contact.title(h.legend).children(`Contact ${contact.index + 1}`),
              SupplierForm.Input(h, `${contact.path}.name`),
              SupplierForm.Input(h, `${contact.path}.phone`),
              contact.remove(h.button).children("Remove")
            )
          ),
          contacts.error(h.p),
          contacts.add(h.button).children("Add another"),
          SupplierForm.Input(h, "payout._tag", { label: "Payout" }),
          Match.value(tag("payout")).pipe(
            Match.tag("Card", () => SupplierForm.Input(h, "payout.holder")),
            Match.tag("Transfer", () => SupplierForm.Input(h, "payout.iban")),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          SupplierForm.Input(h, "notes"),
          SupplierForm.Errors(h),
          submit(h.button).children("Save"),
          SupplierForm.Status(h),
          saved === "" ? null : h.p(saved)
        )
      }
    })
})
