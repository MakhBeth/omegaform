import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "@omega-effect/form"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const SupplierForm = OmegaForm.init().make("SupplierForm", Supplier, {
  save: (supplier) => SaveSupplier.make({ supplier })
})

const Model = Schema.Struct({
  confirmation: Schema.String
})

const Message = UiSchema.TaggedEnum({
  Attempted: {},
  Saved: { confirmation: Schema.String }
})

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: () => ({ confirmation: "" }),
  update: {
    Attempted: ($) => $.set({ confirmation: "" }),
    Saved: ($, { confirmation }) => $.set({ confirmation })
  },
  view: (h, state) =>
    h.main.children(
      h.h1.children("Supplier details"),
      SupplierForm.Form(h, {
        props: { initial: initialSupplier },
        onEmit: {
          Submitted: ({ value }) => Message.Saved({ confirmation: value })
        },
        view: ({ root, submit }) =>
          root(h.form)
            .on("submit", Message.Attempted())
            .children(
              SupplierForm.AutoGen(h),
              SupplierForm.Errors(h),
              submit(h.button).children("Save supplier"),
              SupplierForm.Status(h),
              h.p
                .attrs({ role: "status", "aria-atomic": "true" })
                .children(
                  state.confirmation === "" ? null : state.confirmation
                )
            )
      })
    )
})
