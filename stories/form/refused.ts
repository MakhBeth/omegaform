import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

export class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(({ signup }) =>
    Effect.fail(
      new OmegaForm.Rejected({
        errors: [
          // Without a path, an error is about the whole form.
          { path: "", message: "Your account was not created" },
          { path: "email", message: `${signup.email} already has an account` }
        ]
      })
    ).pipe(Effect.delay("1 second"))
  )
}

const { make } = OmegaForm.init()

const SignupForm = make("SignupForm", Signup, { save: (signup) => SaveSignup.make({ signup }) })

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      props: { initial: { name: "Ada", email: "ada@example.com" } },
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value }) },
      view: (form) =>
        form.root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          form.submit(h.button).children("Sign up"),
          form.reset(h.button).children("Start over"),
          SignupForm.Status(h),
          signedUp === "" ? null : h.p(`Signed up: ${signedUp}`)
        )
    })
})
