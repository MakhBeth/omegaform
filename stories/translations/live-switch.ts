import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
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

const texts = { it: italian, en: undefined }

const LanguageSchema = Schema.Literals(["it", "en"])
const LanguageMessage = UiSchema.TaggedEnum({ Switched: {} })

// What an app with several languages already has: one component that shares the language.
const Language = Html.component({
  name: "Language",
  model: LanguageSchema,
  message: LanguageMessage,
  shares: { value: ({ model }) => model, schema: LanguageSchema, receives: ["Switched"] }
}).make({
  init: () => "it",
  update: ($) => $.model === "it" ? "en" : "it"
})

const form = OmegaForm.extend({ trans: { from: Language, texts: (language) => texts[language] } })

const SignupForm = form.make("SignupForm", Signup, { i18nNamespace: "signup" })

const Message = UiSchema.TaggedEnum({
  SignedUp: { name: Schema.String },
  SwitchedLanguage: {}
})

// Switching the language updates labels and already-visible errors without losing the draft.
const Page = Html.component({
  name: "SignupPage",
  model: Schema.String,
  message: Message,
  reads: { language: Language }
}).make({
  init: () => "",
  update: {
    SignedUp: (_, { name }) => name,
    SwitchedLanguage: ($) => $.send(Language, LanguageMessage.Switched())
  },
  view: (h, signedUp) => {
    const { language } = h.reads
    return h.div(
      h.button
        .attr("type", "button")
        .class("language-switch")
        .on("click", Message.SwitchedLanguage())
        .children(language === "it" ? "Switch to English" : "Passa all’italiano"),
      SignupForm.Form(h, {
        props: { initial: { name: "A" } },
        onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
        view: ({ root, submit }) =>
          root(h.form).children(
            SignupForm.Input(h, "name"),
            SignupForm.Input(h, "email"),
            SignupForm.Input(h, "nickname"),
            SignupForm.Errors(h),
            submit(h.button).children(language === "it" ? "Iscriviti" : "Sign up"),
            signedUp === "" ? null : h.p(language === "it" ? `Iscrizione di ${signedUp}` : `Signed up: ${signedUp}`)
          )
      })
    )
  }
})

export const SignupPage = Component.provide(Page, [Language])
