import { Schema } from "effect"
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
      view: ({ root, submit }) =>
        root(h.form).children(
          SupplierForm.AutoGen(h),
          SupplierForm.Errors(h),
          submit(h.button).children("Save"),
          SupplierForm.Status(h),
          saved === "" ? null : h.p(saved)
        )
    })
})
