import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const { make } = OmegaForm.init()

const SignupForm = make("SignupForm", Signup)

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      props: { initial: { name: "Ada" } },
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
      view: (form) =>
        form.root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          form.submit(h.button).children("Sign up"),
          form.reset(h.button).children("Start over"),
          signedUp === "" ? null : h.p(`Signed up: ${signedUp}`)
        )
    })
})
