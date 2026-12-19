import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const italian = new Map([
  ["signup.fields.name", "Nome"],
  ["signup.fields.email", "Email"],
  ["signup.fields.nickname", "Soprannome"],
  ["form.includes_error", "Il modulo contiene errori"],
  ["validation.empty", "Il campo è obbligatorio"],
  ["validation.email.invalid", "Scrivi un indirizzo come ada@example.com"]
])

const { make } = OmegaForm.init({ trans: (key) => italian.get(key) })

const SignupForm = make("SignupForm", Signup, { i18nNamespace: "signup" })

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
      view: (form) =>
        form.root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          form.submit(h.button).children("Iscriviti"),
          form.reset(h.button).children("Ricomincia"),
          signedUp === "" ? null : h.p(`Iscrizione di ${signedUp}`)
        )
    })
})
