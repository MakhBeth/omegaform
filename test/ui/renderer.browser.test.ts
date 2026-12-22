import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const NameForm = OmegaForm.init().make("NameForm", Schema.Struct({ name: Schema.NonEmptyString }))
const clashing = Object.fromEntries([["ID", "x"]])

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NameForm.Form(h, {
      view: (form) =>
        form.root(h.form).children(
          NameForm.Errors(h),
          NameForm.Input(h, "name", { attrs: clashing }),
          form.submit(h.button).children("Save")
        )
    })
})

let close = () => Promise.resolve()
afterEach(() => close())

it("a link of the summary reaches a control with clashing attrs", async () => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Name" }).click()
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus()
})
