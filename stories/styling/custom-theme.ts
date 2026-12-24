import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import "./custom-theme.css"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const form = OmegaForm.init()

const SignupForm = form.make("SignupForm", Signup)

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      props: { initial: { name: "Ada" } },
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
      view: ({ root, submit }) =>
        root(h.form.attr("class", "green-theme")).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          submit(h.button).children("Sign up"),
          signedUp === "" ? null : h.p(`Signed up: ${signedUp}`)
        )
    })
})
