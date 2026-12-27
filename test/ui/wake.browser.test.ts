import { Effect, Exit, Redacted, Scope } from "effect"
import { HtmlHydrate, HtmlServer } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { Initial } from "../../src/core/shape.ts"
import { OmegaForm } from "../../src/index.ts"
import { type Contact, ContactForm, ContactPage } from "./contact.ts"

const scopes: Array<Scope.Closeable> = []
const containers: Array<Element> = []

afterEach(async () => {
  for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void))
  for (const container of containers.splice(0)) container.remove()
})

/** The page as the server sends it, and a function that runs its code. */
const served = async (props: {
  readonly from?: OmegaForm.Posted
  readonly initial?: Initial<typeof Contact.Encoded>
}) => {
  const { html, state } = await Effect.runPromise(HtmlServer.renderToHtml(ContactPage, props))
  const container = document.body.appendChild(document.createElement("div"))
  container.innerHTML = html
  containers.push(container)
  // SAFETY: it is the state, as a page carries it.
  const sent = JSON.parse(HtmlServer.serializeState(state)) as typeof state
  return {
    form: container.querySelector("form")!,
    wake: async () => {
      const scope = Scope.makeUnsafe()
      scopes.push(scope)
      const hydrated = HtmlHydrate.hydrateEffect(ContactPage, {}, container, sent)
      const root = await Effect.runPromise(Effect.provideService(hydrated, Scope.Scope, scope))
      await Effect.runPromise(root.adopted)
    }
  }
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true })

it("keeps what people typed before the code ran, and saves it", async () => {
  const { form, wake } = await served({})
  const name = field("Name").element()
  await userEvent.fill(field("Name"), "Ada")
  await userEvent.click(page.getByRole("radio", { name: "Pro" }))
  await userEvent.selectOptions(page.getByRole("combobox", { name: "Size" }), "M")
  await userEvent.click(page.getByRole("checkbox", { name: "Bugs" }))
  await userEvent.click(page.getByRole("checkbox", { name: "News" }))
  await userEvent.fill(field("Guests"), "1,50")
  await userEvent.fill(field("Day"), "05")
  await userEvent.fill(field("Month"), "2")
  await userEvent.fill(field("Year"), "2024")
  await userEvent.fill(page.getByLabelText("Password"), "hunter2hunter2")
  await userEvent.fill(field("Notes (optional)"), "one\ntwo")
  await wake()
  expect(document.activeElement).toBe(field("Notes (optional)").element())
  expect(form.isConnected).toBe(true)
  expect(field("Name").element()).toBe(name)
  await expect.element(field("Name")).toHaveValue("Ada")
  await expect.element(field("Guests")).toHaveValue("1,50")
  await expect.element(field("Day")).toHaveValue("05")
  await expect.element(page.getByLabelText("Password")).toHaveValue("hunter2hunter2")
  await userEvent.click(page.getByRole("button", { name: "Send" }))
  await expect.element(page.getByText("true Ada Pro M Bugs true")).toBeInTheDocument()
})

it("goes on from a posted form", async () => {
  const data = new URLSearchParams(
    "name=&plan=Pro&size=M&topics=&news.box=&guests=3&born.day=31&born.month=2&born.year=2024&notes=hi"
    + "&password=hunter2hunter2"
  )
  const { wake } = await served({ from: OmegaForm.read(ContactForm, data).state })
  await wake()
  const told = () => page.getByRole("alert").element().textContent
  await expect.poll(told).toContain("Enter a day from 1 to 29")
  // Without it the errors would open again, under the eyes of who is reading them.
  expect(page.getByRole("alert").element().hasAttribute("autofocus")).toBe(true)
  await expect.element(field("Day")).toHaveValue("31")
  await userEvent.fill(field("Day"), "29")
  await expect.poll(told).not.toContain("Enter a day")
  await expect.poll(told).toContain("Name Enter a value")
  await userEvent.fill(field("Name"), "Ada")
  await userEvent.fill(page.getByLabelText("Password"), "hunter2hunter2")
  await userEvent.click(page.getByRole("button", { name: "Send" }))
  await expect.element(page.getByText("true Ada Pro M false")).toBeInTheDocument()
  await userEvent.click(page.getByRole("button", { name: "Reset" }))
  await expect.element(field("Name")).toHaveValue("")
  await expect.element(field("Notes (optional)")).toHaveValue("")
})

it("keeps what people typed in a form with a secret in `initial`", async () => {
  const { wake } = await served({ initial: { password: Redacted.make("hunter2hunter2") } })
  await userEvent.fill(field("Name"), "Ada")
  await wake()
  await expect.element(field("Name")).toHaveValue("Ada")
  await expect.element(page.getByLabelText("Password")).toHaveValue("hunter2hunter2")
})
