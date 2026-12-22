import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { cdp, page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.init()
const AmountForm = form.make("AmountForm", Schema.Struct({ amount: Schema.Finite }))
const QuantityForm = form.make(
  "QuantityForm",
  Schema.Struct({ quantity: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })) })
)
const NoteForm = form.make("NoteForm", Schema.Struct({ title: Schema.NonEmptyString }))

const BudgetForm = form.make("BudgetForm", Schema.Struct({ budget: Schema.Finite }))

const sent: Array<unknown> = []
const shell = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown })
const update = ($: { readonly model: null }, value: unknown) => {
  sent.push(value)
  return $.model
}

const AmountPage = shell.make({
  init: () => null,
  update,
  view: (h) =>
    AmountForm.Form(h, {
      onEmit: { Submitted: ({ value }) => value },
      view: ({ root, submit }) =>
        root(h.form).children(AmountForm.Input(h, "amount"), submit(h.button).children("Save"))
    })
})

const QuantityPage = shell.make({
  init: () => null,
  update,
  view: (h) =>
    QuantityForm.Form(h, {
      props: { initial: { quantity: 5 } },
      onEmit: { Submitted: ({ value }) => value },
      view: ({ root, submit }) =>
        root(h.form).children(QuantityForm.Input(h, "quantity"), submit(h.button).children("Save"))
    })
})

const NotePage = shell.make({
  init: () => null,
  update,
  view: (h) =>
    NoteForm.Form(h, {
      onEmit: { Submitted: ({ value }) => value },
      view: ({ root, submit }) =>
        root(h.form).children(NoteForm.Input(h, "title"), submit(h.button).children("Save"))
    })
})

const BudgetPage = shell.make({
  init: () => null,
  update,
  view: (h) =>
    BudgetForm.Form(h, {
      props: { initial: { budget: 150 } },
      onEmit: { Submitted: ({ value }) => value },
      view: ({ root, submit }) =>
        root(h.form).children(
          BudgetForm.Input(h, "budget", { kind: "range", max: 200 }),
          submit(h.button).children("Save")
        )
    })
})

let close = () => Promise.resolve()
afterEach(async () => {
  await close()
  sent.length = 0
})

const mount = async (
  component: typeof AmountPage | typeof QuantityPage | typeof NotePage | typeof BudgetPage
) => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  await Effect.runPromise(BrowserHost.mountEffect(component, {}, container).pipe(Scope.provide(scope)))
}

const textbox = async (name: string) => {
  const locator = page.getByRole("textbox", { name })
  await expect.element(locator).toBeVisible()
  // SAFETY: a textbox drawn by OmegaForm here is an input.
  return { locator, input: locator.element() as HTMLInputElement }
}

it("keeps the caret while typing", async () => {
  await mount(AmountPage)
  const { input, locator } = await textbox("Amount")
  await locator.fill("1,50")
  input.setSelectionRange(1, 1)
  await userEvent.keyboard("2")
  await expect.element(locator).toHaveValue("12,50")
  expect(input.selectionStart).toBe(2)
})

it("two clicks in one task step twice", async () => {
  await mount(QuantityPage)
  const { locator } = await textbox("Quantity")
  const increase = page.getByRole("button", { name: "Increase Quantity" }).element()
  // SAFETY: the number input draws its buttons as `button` elements.
  const button = increase as HTMLButtonElement
  button.click()
  button.click()
  await expect.element(locator).toHaveValue("7")
})

const press = (input: HTMLInputElement, key: string) =>
  !input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))

for (
  const [action, act] of [
    ["Home", (input: HTMLInputElement) => press(input, "Home")],
    ["ArrowUp", (input: HTMLInputElement) => press(input, "ArrowUp")],
    ["a click on +", () => page.getByRole("button", { name: "Increase Quantity" }).element().dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    )]
  ] as const
) {
  it(`${action} in the same task as unfinished text leaves it`, async () => {
    await mount(QuantityPage)
    const { input, locator } = await textbox("Quantity")
    input.value = "-"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    act(input)
    await new Promise(requestAnimationFrame)
    await expect.element(locator).toHaveValue("-")
  })
}

it("the buttons control the input", async () => {
  await mount(QuantityPage)
  const { input } = await textbox("Quantity")
  for (const name of ["Increase Quantity", "Decrease Quantity"]) {
    expect(page.getByRole("button", { name }).element().getAttribute("aria-controls")).toBe(input.id)
  }
})

it("a key at a limit still has its default prevented", async () => {
  await mount(QuantityPage)
  const { input, locator } = await textbox("Quantity")
  press(input, "End")
  await expect.element(locator).toHaveValue("20")
  expect(press(input, "ArrowUp")).toBe(true)
  expect(press(input, "PageUp")).toBe(true)
  await expect.element(locator).toHaveValue("20")
})

it("the wheel changes nothing", async () => {
  await mount(QuantityPage)
  const { input, locator } = await textbox("Quantity")
  input.focus()
  input.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }))
  await userEvent.wheel(locator, { delta: { y: -100 } })
  await expect.element(locator).toHaveValue("5")
})

it("Home without limits moves the caret", async () => {
  await mount(AmountPage)
  const { input, locator } = await textbox("Amount")
  await locator.fill("15")
  await userEvent.keyboard("{Home}")
  await expect.poll(() => input.selectionStart).toBe(0)
  await expect.element(locator).toHaveValue("15")
})

for (
  const [kind, component, name, value] of [
    ["number", AmountPage, "Amount", { amount: 4 }],
    ["string", NotePage, "Title", { title: "4" }]
  ] as const
) {
  it(`Enter that confirms a composition doesn't submit a ${kind} input`, async () => {
    await mount(component)
    const { input, locator } = await textbox(name)
    input.focus()
    // SAFETY: the Playwright provider runs Chromium, where this is a CDP session.
    const session = cdp() as unknown as {
      readonly send: (method: string, params: Readonly<Record<string, number | string>>) => Promise<unknown>
    }
    await session.send("Input.imeSetComposition", { text: "4", selectionStart: 1, selectionEnd: 1 })
    await session.send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 229
    })
    await session.send("Input.insertText", { text: "4" })
    await expect.element(locator).toHaveValue("4")
    expect(sent).toEqual([])
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent).toEqual([value])
  })
}

it("starts at its value whatever the limits", async () => {
  await mount(BudgetPage)
  const locator = page.getByRole("slider", { name: "Budget" })
  await expect.element(locator).toBeVisible()
  // SAFETY: a slider drawn by OmegaForm here is an input.
  const slider = locator.element() as HTMLInputElement
  expect(slider.value).toBe("150")
  slider.focus()
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(page.getByText("151", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Save" }).click()
  await expect.poll(() => sent).toEqual([{ budget: 151 }])
})
