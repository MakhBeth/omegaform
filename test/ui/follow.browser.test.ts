import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { expect, it } from "vitest"
import { page } from "vitest/browser"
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
