import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const italian: OmegaForm.Messages = {
  "signup.fields.name": "Nome",
  "signup.fields.email": "Email",
  "signup.fields.nickname": "Soprannome",
  "form.includes_error": "Il modulo contiene errori",
  "form.optional": "opzionale",
  "validation.empty": "Compila questo campo",
  "validation.string.minLength": ({ minLength }) => `Scrivi almeno ${minLength} caratteri`,
  "validation.email.invalid": "Scrivi un indirizzo come ada@example.com"
}

const SignupForm = OmegaForm.make("SignupForm", Signup, { i18nNamespace: "signup" })

const Message = UiSchema.TaggedEnum({
  SignedUp: { name: Schema.String },
  SwitchedLanguage: {}
})

const Model = Schema.Struct({
  locale: Schema.Literals(["it", "en"]),
  signedUp: Schema.String
})

// Changing `trans` updates labels and already-visible errors without losing the draft.
export const SignupPage = Html.component({ name: "SignupPage", model: Model, message: Message }).make({
  init: () => ({ locale: "it", signedUp: "" }),
  update: {
    SignedUp: ($, { name }) => $.evolve({ signedUp: name }),
    SwitchedLanguage: ($) => $.evolve({ locale: $.model.locale === "it" ? "en" : "it" })
  },
  view: (h, { locale, signedUp }) =>
    OmegaForm.Language(h, {
      props: { trans: locale === "it" ? italian : undefined },
      view: () =>
        h.div(
          h.button
            .attr("type", "button")
            .class("language-switch")
            .on("click", Message.SwitchedLanguage())
            .children(locale === "it" ? "Switch to English" : "Passa all’italiano"),
          SignupForm.Form(h, {
            props: { initial: { name: "A" } },
            onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                SignupForm.Input(h, "name"),
                SignupForm.Input(h, "email"),
                SignupForm.Input(h, "nickname"),
                SignupForm.Errors(h),
                submit(h.button).children(locale === "it" ? "Iscriviti" : "Sign up"),
                signedUp === "" ? null : h.p(locale === "it" ? `Iscrizione di ${signedUp}` : `Signed up: ${signedUp}`)
              )
          })
        )
    })
})
