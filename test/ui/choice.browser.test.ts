import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { cdp, page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const countries = [
  { value: "IT", label: "Italy" },
  { value: "DE", label: "Germany" },
  { value: "GR", label: "Greece" }
] as const

const Country = Schema.Literals(["IT", "DE", "GR"])
const Trip = Schema.Struct({
  news: Schema.Boolean,
  answer: Schema.Literals([true, false]),
  size: Schema.Literals([1, 2, 3]),
  country: Country,
  second: Schema.NullOr(Country),
  days: Schema.Array(Schema.Literals(["mon", "tue", "wed"])),
  visited: Schema.NonEmptyArray(Country),
  city: Schema.String
})

const { Errors, Form, Input } = OmegaForm.init().make("TripForm", Trip)

type Trip = typeof Trip.Encoded
type Draw = (h: Html.H<unknown>) => ReturnType<typeof Input<unknown, "news">>

const sent: Array<unknown> = []
let values: { readonly [K in keyof Trip]?: unknown } = {}

let close = () => Promise.resolve()
afterEach(async () => {
  await close()
  sent.length = 0
})

const valid: Trip = {
  news: false,
  answer: true,
  size: 1,
  country: "IT",
  second: null,
  days: [],
  visited: ["IT"],
  city: "Rome"
}

const formOf = (draw: Draw, initial: unknown) =>
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($, value) => {
      sent.push(value)
      return $.model
    },
    view: (h) =>
      Form(h, {
        // SAFETY: some tests start from a value the schema refuses.
        props: { initial: initial as Trip },
        onEmit: { Submitted: ({ value }) => value },
        view: (form) => {
          values = form.values
          return form.root(h.form).children(
            draw(h),
            Errors(h),
            form.submit(h.button).children("Save"),
            form.reset(h.button).children("Reset")
          )
        }
      })
  })

const mount = async (draw: Draw, initial: unknown = valid) => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  const before = close
  close = async () => {
    await before()
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
    close = () => Promise.resolve()
  }
  await Effect.runPromise(BrowserHost.mountEffect(formOf(draw, initial), {}, container).pipe(Scope.provide(scope)))
}

const without = (key: keyof Trip) => Object.fromEntries(Object.entries(valid).filter(([name]) => name !== key))

const save = page.getByRole("button", { name: "Save" })
const combobox = (name: string) => page.getByRole("combobox", { name })
const option = (name: string) => page.getByRole("option", { name })
const described = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent)

it("a checkbox keeps true and false, and isn't called required", async () => {
  await mount((h) => Input(h, "news", { hint: "Once a month", tip: "Stop any time" }))
  const box = page.getByRole("checkbox", { name: "News" })
  await expect.element(box).not.toBeChecked()
  expect(box.element().hasAttribute("aria-required")).toBe(false)
  expect(described(box.element())).toEqual(["Once a month", "Stop any time"])
  await page.getByText("News", { exact: true }).click()
  await expect.element(box).toBeChecked()
  await expect.poll(() => values.news).toBe(true)
  await box.click()
  await expect.poll(() => values.news).toBe(false)
})

it("radio buttons write the value, not its text", async () => {
  await mount((h) => Input(h, "size", { kind: "radio" }))
  const group = page.getByRole("radiogroup", { name: "Size" })
  await expect.element(group).toBeVisible()
  await group.getByRole("radio", { name: "3" }).click()
  await expect.poll(() => values.size).toBe(3)
  await userEvent.keyboard("{ArrowUp}")
  await expect.poll(() => values.size).toBe(2)
})

it("a yes or no question starts without an answer", async () => {
  await mount((h) => Input(h, "answer", { kind: "radio" }), without("answer"))
  const yes = page.getByRole("radio", { name: "Yes" })
  const no = page.getByRole("radio", { name: "No" })
  await expect.element(yes).not.toBeChecked()
  await expect.element(no).not.toBeChecked()
  await save.click()
  await expect.element(page.getByRole("alert")).toHaveTextContent("The form includes errorsAnswer Enter a value")
  await no.click()
  await expect.poll(() => values.answer).toBe(false)
})

it("two forms with the same radio buttons don't share the choice", async () => {
  await mount((h) => Input(h, "size", { kind: "radio" }))
  await mount((h) => Input(h, "size", { kind: "radio" }))
  await page.getByRole("radio", { name: "3" }).nth(1).click()
  await expect.element(page.getByRole("radio", { name: "3" }).nth(1)).toBeChecked()
  await expect.element(page.getByRole("radio", { name: "1" }).nth(0)).toBeChecked()
})

it("a select writes the value, not its text", async () => {
  await mount((h) => Input(h, "size"))
  await userEvent.selectOptions(combobox("Size"), "2")
  await expect.poll(() => values.size).toBe(2)
})

it("the blank option and × empty a select, and × leaves the focus on it", async () => {
  await mount((h) => Input(h, "second", { options: countries }), { ...valid, second: "DE" })
  const select = combobox("Second (optional)")
  await expect.element(select).toHaveDisplayValue("Germany")
  await userEvent.selectOptions(select, "")
  await expect.poll(() => values.second).toBe(null)
  expect(page.getByRole("button", { name: "Clear Second" }).query()).toBe(null)
  await userEvent.selectOptions(select, "Greece")
  await page.getByRole("button", { name: "Clear Second" }).click()
  await expect.poll(() => values.second).toBe(null)
  await expect.element(select).toHaveFocus()
})

it("shows a value that isn't among the options", async () => {
  await mount((h) => Input(h, "country", { options: countries }), { ...valid, country: "FR" })
  await expect.element(combobox("Country")).toHaveDisplayValue("FR")
  await save.click()
  await expect.element(page.getByRole("alert")).toHaveTextContent("The form includes errorsCountry Choose from IT, DE, GR")
})

it("a readonly select can't be changed", async () => {
  await mount((h) => Input(h, "country", { attrs: { readonly: "" } }))
  await expect.element(combobox("Country")).toBeDisabled()
  await expect.element(page.getByRole("button", { name: "Clear Country" })).toBeDisabled()
})

it("several values, in the order of the options", async () => {
  await mount((h) => Input(h, "days"))
  const days = combobox("Days (optional)")
  await expect.element(days).toBeVisible()
  // SAFETY: the kit draws the trigger as a button.
  const trigger = days.element() as HTMLButtonElement
  trigger.focus()
  await userEvent.keyboard("{ArrowDown}")
  await expect.element(page.getByRole("listbox", { name: "Days (optional)" })).toBeVisible()
  await option("tue").click()
  await expect.poll(() => values.days).toEqual(["tue"])
  await option("mon").click()
  await expect.poll(() => values.days).toEqual(["mon", "tue"])
  await option("mon").click()
  await option("tue").click()
  await expect.poll(() => values.days).toEqual([])
  await userEvent.keyboard("{Escape}")
  await expect.element(days).toHaveFocus()
})

it("links a multiple select with its hint and its error", async () => {
  await mount((h) => Input(h, "visited", { hint: "At least one" }), without("visited"))
  const visited = combobox("Visited")
  await expect.element(visited).toHaveAttribute("aria-required", "true")
  await save.click()
  await expect.element(visited).toHaveAttribute("aria-invalid", "true")
  expect(described(visited.element())).toEqual(["At least one", "Enter a value"])
})

it("an error on one item belongs to the field", async () => {
  await mount((h) => Input(h, "days"), { ...valid, days: ["mon", "sun"] })
  await expect.element(combobox("Days (optional)")).toHaveTextContent("mon, sun▾")
  await save.click()
  await expect.element(combobox("Days (optional)")).toHaveAttribute("aria-invalid", "true")
  await page.getByRole("link", { name: "Days" }).click()
  await expect.element(combobox("Days (optional)")).toHaveFocus()
})

const country: Draw = (h) => Input(h, "country", { kind: "autocomplete", options: countries })

it("Enter picks a suggestion, and only the next one submits", async () => {
  await mount(country, without("country"))
  const input = combobox("Country")
  await expect.element(input).toHaveAttribute("aria-required", "true")
  await input.click()
  await userEvent.keyboard("ger")
  await expect.element(option("Germany")).toBeVisible()
  await userEvent.keyboard("{Enter}")
  await expect.element(input).toHaveValue("Germany")
  await expect.poll(() => values.country).toBe("DE")
  expect(sent).toEqual([])
  await expect.element(option("Germany")).not.toBeInTheDocument()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => sent).toEqual([{ ...valid, country: "DE" }])
})

it("Enter on text that matches nothing doesn't submit", async () => {
  await mount(country)
  const input = combobox("Country")
  await input.fill("xyz")
  await expect.element(page.getByText("No option matches")).toBeVisible()
  await userEvent.keyboard("{Enter}{Enter}")
  await expect.element(input).toHaveValue("xyz")
  expect(sent).toEqual([])
  expect(page.getByRole("alert").element().textContent).toBe("")
})

it("leaving after a whole option picks it, and other text goes", async () => {
  await mount(country, without("country"))
  const input = combobox("Country")
  await input.click()
  await userEvent.keyboard("greece")
  await userEvent.tab()
  await expect.poll(() => values.country).toBe("GR")
  await expect.element(input).toHaveValue("Greece")
  await input.fill("ger")
  await userEvent.tab()
  await expect.element(input).toHaveValue("Greece")
  expect(values.country).toBe("GR")
})

it("× and Escape empty an autocomplete", async () => {
  await mount((h) => Input(h, "second", { kind: "autocomplete", options: countries }), { ...valid, second: "IT" })
  const input = combobox("Second (optional)")
  await expect.element(input).toHaveValue("Italy")
  await page.getByRole("button", { name: "Clear Second" }).click()
  await expect.element(input).toHaveValue("")
  await expect.element(input).toHaveFocus()
  await expect.poll(() => values.second).toBe(null)
  await userEvent.keyboard("ita{Enter}")
  await expect.poll(() => values.second).toBe("IT")
  await expect.element(option("Italy")).not.toBeInTheDocument()
  await userEvent.keyboard("{Escape}")
  await expect.poll(() => values.second).toBe(null)
})

it("a reset replaces what an autocomplete shows", async () => {
  await mount(country)
  const input = combobox("Country")
  await input.fill("ger")
  await userEvent.keyboard("{Enter}")
  await expect.element(input).toHaveValue("Germany")
  await page.getByRole("button", { name: "Reset" }).click()
  await expect.element(input).toHaveValue("Italy")
})

it("a readonly autocomplete can't be changed", async () => {
  await mount((h) => Input(h, "country", { kind: "autocomplete", options: countries, attrs: { readonly: "" } }))
  await expect.element(combobox("Country")).toHaveAttribute("readonly")
  await expect.element(page.getByRole("button", { name: "Clear Country" })).toBeDisabled()
})

it("several values as chips", async () => {
  await mount((h) => Input(h, "visited", { kind: "autocompletemultiple", options: countries }))
  const input = combobox("Visited")
  await input.click()
  await userEvent.keyboard("gree{Enter}")
  await expect.poll(() => values.visited).toEqual(["IT", "GR"])
  await userEvent.keyboard("ger{Enter}")
  await expect.poll(() => values.visited).toEqual(["IT", "GR", "DE"])
  await page.getByRole("button", { name: "Remove Italy" }).click()
  await expect.poll(() => values.visited).toEqual(["GR", "DE"])
  await input.click()
  await userEvent.keyboard("{Backspace}")
  await expect.poll(() => values.visited).toEqual(["GR"])
  await userEvent.keyboard("italy")
  await userEvent.tab()
  await expect.poll(() => values.visited).toEqual(["GR", "IT"])
  await expect.element(input).toHaveValue("")
  expect(sent).toEqual([])
})

it("Enter that confirms a composition doesn't submit an autocomplete", async () => {
  await mount(country)
  const input = combobox("Country")
  await input.click()
  // SAFETY: the Playwright provider runs Chromium, where this is a CDP session.
  const session = cdp() as unknown as {
    readonly send: (method: string, params: Readonly<Record<string, number | string>>) => Promise<unknown>
  }
  await session.send("Input.imeSetComposition", { text: "g", selectionStart: 1, selectionEnd: 1 })
  await session.send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 229
  })
  await session.send("Input.insertText", { text: "g" })
  expect(sent).toEqual([])
  expect(values.country).toBe("IT")
})

it("options for a field of any text", async () => {
  await mount((h) => Input(h, "city", { kind: "select", options: [{ value: "Turin", label: "Torino" }] }))
  await expect.element(combobox("City (optional)")).toHaveDisplayValue("Rome")
  await userEvent.selectOptions(combobox("City (optional)"), "Torino")
  await expect.poll(() => values.city).toBe("Turin")
})
