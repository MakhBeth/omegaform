import { Effect, Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  plan: Schema.Literals(["Free", "Pro"]),
  note: Schema.NullOr(Schema.String)
})

class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {
  // It stands in for your server.
  static readonly layer = this.toLayer(({ signup }) => Effect.succeed(signup.name).pipe(Effect.delay("1 second")))
}

const SignupForm = OmegaForm.init().make("SignupForm", Signup, {
  save: (signup) => SaveSignup.make({ signup })
})

const Message = UiSchema.TaggedEnum({ Attempted: {}, SignedUp: { name: Schema.String } })

const Page = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: { Attempted: () => "", SignedUp: (_, { name }) => name },
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value }) },
      view: ({ root, submit }) =>
        root(h.form).on("submit", Message.Attempted()).children(
          SignupForm.AutoGen(h),
          SignupForm.Errors(h),
          submit(h.button).children("Sign up"),
          SignupForm.Status(h),
          h.p.attr("role", "status").children(signedUp === "" ? null : `Welcome, ${signedUp}`)
        )
    })
})

export const SignupPage = Component.provide(Page, SaveSignup.layer)
