import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as Feedback from "../../src/Feedback.ts"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"
import * as Messages from "../../src/Messages.ts"
import { SaveSignup, Signup } from "./signup-data.ts"

const SignupForm = Form.make("SignupForm", Signup).pipe(
  Form.withMessages(Messages.english),
  Form.withSave((signup) => SaveSignup.make({ signup }))
)

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

const Page = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm(h, {
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          Input.text(SignupForm, "name"),
          Input.email(SignupForm, "email"),
          Feedback.errors(SignupForm),
          submit(h.button).children("Sign up"),
          Feedback.status(SignupForm),
          h.p.attr("role", "status").children(signedUp === "" ? null : `Welcome, ${signedUp}`)
        )
    })
})

export const SignupPage = Component.provide(Page, SaveSignup.layer)
