import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"
import { Accepted, checkbox } from "./checkbox.ts"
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
      view: ({ root, submit }) =>
        root(h.form).children(
          UserForm.Errors(h),
          UserForm.Input(h, "name", { attrs: clashing }),
          UserForm.Input(h, "score", { kind: "rating" }),
          submit(h.button).children("Save")
        )
    })
})

const TermsForm = OmegaForm.init({
  inputs: { checkbox },
  errors: (h, { entries, focus }) =>
    h.div(entries.map(({ id, label, path }) =>
      id === undefined
        ? null
        : h.a.key(path).attr("href", `#${id}`).on("click", focus(id), { preventDefault: true }).children(`Fix ${label}`)
    ))
}).make("TermsForm", Schema.Struct({ terms: Accepted }))

const TermsPage = Html.component({ name: "TermsPage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    TermsForm.Form(h, {
      view: ({ root, submit }) =>
        root(h.form).children(
          TermsForm.Errors(h),
          TermsForm.Input(h, "terms", { kind: "checkbox" }),
          submit(h.button).children("Save")
        )
    })
})

let close = () => Promise.resolve()
const mount = async (component: typeof Page | typeof TermsPage) => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  await Effect.runPromise(BrowserHost.mountEffect(component, {}, container).pipe(Scope.provide(scope)))
}
afterEach(() => close())

it("a link of the summary reaches a control with clashing attrs", async () => {
  await mount(Page)
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Name" }).click()
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus()
})

it("a link of the summary reaches a control drawn in a component", async () => {
  await mount(Page)
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Score" }).click()
  await expect.element(page.getByRole("radiogroup", { name: "Score" })).toHaveFocus()
})

it("belongs to its native form", async () => {
  await mount(Page)
  const input = page.getByRole("textbox", { name: "Name" })
  await expect.element(input).toBeInTheDocument()
  const element = input.element()
  expect(element instanceof HTMLInputElement && element.form).toBe(document.querySelector("form"))
})

it("focuses a renderer that skips the wrapper from the summary", async () => {
  await mount(TermsPage)
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("link", { name: "Fix Terms" }).click()
  await expect.element(page.getByRole("checkbox", { name: "Terms" })).toHaveFocus()
})

it("keeps the focus on a summary drawn from init", async () => {
  await mount(TermsPage)
  await page.getByRole("button", { name: "Save" }).click()
  await expect.element(page.getByRole("alert")).toHaveFocus()
  await page.getByRole("link", { name: "Fix Terms" }).click()
  await expect.element(page.getByRole("checkbox", { name: "Terms" })).toHaveFocus()
})
