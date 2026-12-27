import { Effect, Exit, Schema, Scope } from "effect"
import { Command } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const Team = Schema.Struct({
  name: Schema.NonEmptyString,
  revision: Schema.Finite,
  people: Schema.Array(Schema.Struct({ email: Schema.NonEmptyString }))
})
const TeamForm = OmegaForm.init().make("TeamForm", Team, { followInitial: true })

const TeamPage = Html.component({
  name: "TeamPage",
  props: Schema.Struct({ name: Schema.String, revision: Schema.Finite }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    TeamForm.Form(h, {
      props: { initial: { ...h.props, people: [{ email: "ada@example.com" }] } },
      view: ({ array, root }) =>
        root(h.form).children(
          TeamForm.Input(h, "name"),
          array("people").rows.map((row) => row.root(h.div).children(TeamForm.Input(h, `${row.path}.email`)))
        )
    })
})

it("a new initial leaves the focus where it is, also in a row", async () => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  const mount = BrowserHost.mountEffect(TeamPage, { name: "one", revision: 1 }, container)
  const root = Effect.runSync(Scope.provide(mount, scope))
  const name = page.getByRole("textbox", { name: "Name" })
  const email = page.getByRole("textbox", { name: "Email" })
  await email.click()
  root.setProps({ name: "two", revision: 2 })
  await expect.element(name).toHaveValue("two")
  await expect.element(email).toHaveFocus()
  await name.click()
  root.setProps({ name: "three", revision: 3 })
  await expect.element(name).toHaveValue("three")
  await expect.element(name).toHaveFocus()
  await Effect.runPromise(Scope.close(scope, Exit.void))
  container.remove()
})

const Price = Schema.Struct({ amount: Schema.NonEmptyString })

class SavePrice extends Command.Service<SavePrice>()("SavePrice", {
  success: Price,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(() => Effect.succeed({ amount: "19.95" }).pipe(Effect.delay("50 millis")))
}

const PriceForm = OmegaForm.init().make("PriceForm", Price, {
  save: () => SavePrice.make(),
  followInitial: (price) => price
})

const PricePage = Html.component({ name: "PricePage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    PriceForm.Form(h, {
      props: { initial: { amount: "19.95" } },
      view: ({ root, submit }) =>
        root(h.form).children(PriceForm.Input(h, "amount"), submit(h.button).children("Save"))
    })
})

it("the answer of a save leaves the focus on the button", async () => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  const mount = BrowserHost.mountEffect(PricePage, {}, container)
  Effect.runSync(Scope.provide(Effect.provide(mount, SavePrice.layer), scope))
  const amount = page.getByRole("textbox", { name: "Amount" })
  await amount.fill("19.9500")
  await userEvent.keyboard("{Enter}")
  await expect.element(amount).toHaveValue("19.95")
  await expect.element(page.getByRole("button", { name: "Save" })).toHaveFocus()
  await Effect.runPromise(Scope.close(scope, Exit.void))
  container.remove()
})
