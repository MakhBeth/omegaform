import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, beforeEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const UserForm = OmegaForm.init({ inputs: { rating } }).make(
  "UserForm",
  Schema.Struct({ name: Schema.NonEmptyString, score: Schema.Number })
)
const clashing = Object.fromEntries([["ID", "x"]])

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    UserForm.Form(h, {
      view: (form) =>
        form.root(h.form).children(
          UserForm.Errors(h),
          UserForm.Input(h, "name", { attrs: clashing }),
          UserForm.Input(h, "score", { type: "rating" }),
          form.submit(h.button).children("Save")
        )
    })
})

let close = () => Promise.resolve()
beforeEach(async () => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))
})
afterEach(() => close())

it("a link of the summary reaches a control with clashing attrs", async () => {
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Name" }).click()
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus()
})

it("a link of the summary reaches a control drawn in a component", async () => {
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Score" }).click()
  await expect.element(page.getByRole("radiogroup", { name: "Score" })).toHaveFocus()
})

it("belongs to its native form", async () => {
  const input = page.getByRole("textbox", { name: "Name" })
  await expect.element(input).toBeInTheDocument()
  const element = input.element()
  expect(element instanceof HTMLInputElement && element.form).toBe(document.querySelector("form"))
})
