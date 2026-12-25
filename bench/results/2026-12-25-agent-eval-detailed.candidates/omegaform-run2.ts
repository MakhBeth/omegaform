import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { OmegaForm } from "@omega-effect/form"
import { Supplier, SaveSupplier, initialSupplier } from "./contract.ts"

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
            submit(h.button).children("Save"),
            SupplierForm.Status(h),
            h.p
              .attr("role", "status")
              .children(state.confirmation === "" ? null : state.confirmation)
          )
    })
})
