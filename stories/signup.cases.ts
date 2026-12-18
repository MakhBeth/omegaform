import { Effect } from "effect"
import { Case } from "effect/ui/testing"
import { OmegaForm } from "../src/index.ts"
import { SaveSignup, signupPage } from "./signup.ts"

const accepts = SaveSignup.toLayer(({ signup }) => Effect.succeed(signup.name).pipe(Effect.delay("1 second")))

const neverAnswers = SaveSignup.toLayer(() => Effect.never)

const refuses = SaveSignup.toLayer(({ signup }) =>
  Effect.fail(
    new OmegaForm.Rejected({
      errors: [
        { path: "", message: "Your account was not created" },
        { path: "email", message: `${signup.email} already has an account` }
      ]
    })
  ).pipe(Effect.delay("1 second"))
)

const italian = new Map([
  ["signup.fields.name", "Nome"],
  ["signup.fields.email", "Email"],
  ["signup.fields.nickname", "Soprannome"],
  ["form.includes_error", "Il modulo contiene errori"],
  ["form.saving", "Salvataggio in corso…"],
  ["validation.email.invalid", "Scrivi un indirizzo come ada@example.com"]
])

const English = signupPage({ submit: "Sign up", reset: "Start over" })
const Italian = signupPage({ submit: "Iscriviti", reset: "Ricomincia", trans: (key) => italian.get(key) })

/** The signup page in front of different servers: a test can mount these, and so can a story. */
export const SignupCases = Case.make(English, {
  accepted: { layer: accepts },
  saving: { layer: neverAnswers },
  refused: { layer: refuses }
})

export const ItalianCases = Case.make(Italian, { accepted: { layer: accepts } })
