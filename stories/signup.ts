import { Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../src/index.ts"
import type { Trans } from "../src/core/validate.ts"

const Email = Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" })

export const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Email,
  nickname: Schema.NullOr(Schema.String.check(Schema.isMinLength(3)))
})

/** Saves a signup. Each story brings its own server, as a Layer. */
export class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {}

export const SignupEvents = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

/** A page with a whole form: text fields, the summary of its errors, what it is doing, and its two buttons. */
export const signupPage = (texts: { readonly submit: string; readonly reset: string; readonly trans?: Trans }) => {
  const { submit, reset, ...config } = texts
  const SignupForm = OmegaForm.init(config).make("SignupForm", Signup, {
    i18nNamespace: "signup",
    save: (signup) => SaveSignup.make({ signup })
  })
  return Html.component({
    name: "SignupPage",
    model: Schema.String,
    message: SignupEvents,
    events: SignupEvents
  }).make({
    init: () => "",
    update: ($, message) => $.set(message.name).emit(message),
    view: (h, signedUp) =>
      SignupForm.Form(h, {
        props: { initial: { name: "Ada" } },
        onEmit: { Submitted: ({ value }) => SignupEvents.SignedUp({ name: value }) },
        view: (form) =>
          form.root(h.form.class("demo")).children(
            SignupForm.Errors(h),
            SignupForm.Input(h, "name"),
            SignupForm.Input(h, "email"),
            SignupForm.Input(h, "nickname"),
            h.div.class("actions").children(
              form.submit(h.button).children(submit),
              form.reset(h.button).children(reset)
            ),
            SignupForm.Status(h),
            signedUp === "" ? null : h.p(`Signed up: ${signedUp}`)
          )
      })
  })
}
