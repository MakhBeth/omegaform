import { OmegaForm } from "@omega-effect/form"
import { Schema } from "effect"
import { Html } from "effect/ui/html"

const SignupForm = OmegaForm.init().make("SignupForm", Schema.Struct({ name: Schema.NonEmptyString }))

export const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => SignupForm.Form(h, { view: ({ submit }) => h.div(SignupForm.Input(h, "name"), submit(h.button)) })
})
