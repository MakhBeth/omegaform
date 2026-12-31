import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { SaveSignup, Signup } from "./signup-data.ts"

const SignupForm = OmegaForm.make("SignupForm", Signup, {
  save: (signup) => SaveSignup.make({ signup })
})

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

const Page = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Errors(h),
          submit(h.button).children("Sign up"),
          SignupForm.Status(h),
          h.p.attr("role", "status").children(signedUp === "" ? null : `Welcome, ${signedUp}`)
        )
    })
})

export const SignupPage = Component.provide(Page, SaveSignup.layer)
