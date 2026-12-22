import { Effect, Predicate, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Signup = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

export class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(({ signup }) => Effect.succeed(signup.name).pipe(Effect.delay("1 second")))
}

// Adapter for an external i18n library (e.g. i18next, Paraglide, FormatJS).
const catalog = new Map([
  ["signup.fields.name", "Nome"],
  ["signup.fields.email", "Email"],
  ["signup.fields.nickname", "Soprannome"],
  ["form.includes_error", "Il modulo contiene errori"],
  ["form.optional", "opzionale"],
  ["form.saving", "Salvataggio…"],
  ["validation.empty", "Compila questo campo"],
  ["validation.string.minLength", "Scrivi almeno {{minLength}} caratteri"],
  ["validation.email.invalid", "Scrivi un indirizzo come ada@example.com"]
])

const t: OmegaForm.Trans = (key, params) => {
  const template = catalog.get(key)
  if (template === undefined) return undefined
  return params === undefined
    ? template
    : template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
        const value = params[name]
        return Predicate.isString(value) || Predicate.isNumber(value) ? String(value) : ""
      })
}

const form = OmegaForm.init({ trans: t })

const SignupForm = form.make("SignupForm", Signup, {
  i18nNamespace: "signup",
  save: (signup) => SaveSignup.make({ signup })
})

const Message = UiSchema.TaggedEnum({ SignedUp: { name: Schema.String } })

export const SignupPage = Html.component({ name: "SignupPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, signedUp) =>
    SignupForm.Form(h, {
      // Partial per-form override merges on top of `init({ trans })`.
      props: {
        initial: { name: "A" },
        trans: { "form.saving": "Creazione account…" }
      },
      onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "email"),
          SignupForm.Input(h, "nickname"),
          SignupForm.Errors(h),
          submit(h.button).children("Iscriviti"),
          SignupForm.Status(h),
          signedUp === "" ? null : h.p(`Iscrizione di ${signedUp}`)
        )
    })
})
