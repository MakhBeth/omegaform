import { layer } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as signupTogether from "../../stories/modules/signup-together.ts"
import * as signup from "../../stories/modules/signup.ts"
import * as supplierTogether from "../../stories/modules/supplier-together.ts"
import * as supplier from "../../stories/modules/supplier.ts"

/** The forms the docs show, which act the same from the small modules and from `OmegaForm`. */

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const radio = (name: string) => HtmlLocator.role("radio", { name })
const links = HtmlLocator.role("link")
const first = HtmlLocator.role("group", { name: "Contact 1" })

layer(TestHost.layer(), { buildPerTest: true })("the forms of the docs", (it) => {
  for (const [way, { SignupPage }] of Object.entries({ modules: signup, OmegaForm: signupTogether })) {
    it.effect(`a small form: ${way}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(SignupPage, {})
        yield* play.click(button("Sign up"))
        yield* play.expect(links).toHaveCount(2)
        yield* play.type(textbox("Name"), "Ada")
        yield* play.type(textbox("Email"), "ada@example.com")
        yield* play.expect(links).toHaveCount(0)
        yield* play.click(button("Sign up"))
        yield* TestClock.adjust("2 seconds")
        yield* play.expect(Locator.text("Welcome, Ada")).toHaveCount(1)
      }))
  }

  for (const [way, { SupplierPage }] of Object.entries({ modules: supplier, OmegaForm: supplierTogether })) {
    it.effect(`a large form: ${way}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(SupplierPage, {})
        yield* play.type(textbox("Name").pipe(Locator.inside(first)), "Bob")
        yield* play.click(button("Save"))
        // The name, the tier, the score, the phone of the first contact and the payout. The second contact is empty.
        yield* play.expect(links).toHaveCount(5)
        yield* play.type(textbox("Phone").pipe(Locator.inside(first)), "555 0100")
        yield* play.type(HtmlLocator.role("textbox", { name: "Name" }).pipe(Locator.and(Locator.attr("name", "name"))), "Ada")
        yield* play.click(radio("Priority"))
        yield* play.change(radio("4 stars"), "on")
        yield* play.click(radio("Card"))
        yield* play.click(button("Save"))
        yield* play.expect(links).toHaveCount(1)
        yield* play.type(textbox("Holder"), "Ada")
        yield* play.click(button("Save"))
        yield* TestClock.adjust("2 seconds")
        yield* play.expect(Locator.text("Saved: Ada, 4 stars, contacts: 1")).toHaveCount(1)
      }))
  }
})
