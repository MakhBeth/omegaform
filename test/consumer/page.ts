import { OmegaForm } from "@omega-effect/form"
import { Schema } from "effect"
import { Html } from "effect/ui/html"

const Signup = Schema.Struct({ name: Schema.NonEmptyString, plan: Schema.Literals(["Free", "Pro"]) })
const SignupForm = OmegaForm.init().make("SignupForm", Signup)

export const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    SignupForm.Form(h, {
      props: { initial: { name: "Ada" } },
      view: ({ root, submit }) =>
        root(h.form).children(
          SignupForm.Input(h, "name"),
          // @ts-expect-error The types of the package refuse a path the schema doesn't have.
          SignupForm.Input(h, "nam"),
          SignupForm.AutoGen(h, { pick: ["plan"] }),
          SignupForm.Errors(h),
          submit(h.button).children("Sign up")
        )
    })
})
