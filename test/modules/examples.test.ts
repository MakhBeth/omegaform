import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { TestClock } from "effect/testing"
import * as signupTogether from "../../stories/modules/signup-together.ts"
import * as signup from "../../stories/modules/signup.ts"
import * as supplierTogether from "../../stories/modules/supplier-together.ts"
import * as supplier from "../../stories/modules/supplier.ts"

/** The forms the docs show, which act the same from the small modules and from `OmegaForm`. */

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const said = (text: string) => HtmlLocator.role("status").pipe(HtmlLocator.text(text))

layer(TestHost.layer(), { buildPerTest: true })("the forms of the docs", (it) => {
  for (const [way, { SignupPage }] of Object.entries({ modules: signup, OmegaForm: signupTogether })) {
    it.effect(`a small form: ${way}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(SignupPage, {})
        yield* play.click(button("Sign up"))
        yield* play.expect(HtmlLocator.role("link")).toHaveCount(2)
        yield* play.type(textbox("Name"), "Ada")
        yield* play.type(textbox("Email"), "ada@example.com")
        yield* play.expect(HtmlLocator.role("link")).toHaveCount(0)
        yield* play.click(button("Sign up"))
        yield* TestClock.adjust("1 second")
        yield* play.expect(said("Welcome, Ada")).toHaveCount(1)
      }))
  }

  for (const [way, { SupplierPage }] of Object.entries({ modules: supplier, OmegaForm: supplierTogether })) {
    it.effect(`a large form: ${way}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(SupplierPage, {})
        yield* play.click(button("Save"))
        // The name, the tier, the score, a contact and the payout. No link for the second contact, which is empty too.
        yield* play.expect(HtmlLocator.role("link")).toHaveCount(5)
      }))
  }
})
