import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

// Override only the wording you want; every other key keeps its English default.
const form = OmegaForm.init({
  trans: {
    "form.includes_error": "There is a problem",
    "form.optional": "if you have one",
    "validation.string.minLength": ({ minLength }) => `Use at least ${minLength} characters`
  }
})

const SignupForm = form.make("SignupForm", Signup)

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      props: { initial: { name: "A" } },
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          submit(h.button).children("Sign up"),
          signedUp === "" ? null : h.p(`Signed up: ${signedUp}`)
        )
    })
})
