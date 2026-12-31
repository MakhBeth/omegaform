import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { cdp, page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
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
    even: Schema.NullOr(Schema.Literals([2, 3, 4]).check(Schema.makeFilter((n) => n % 2 === 0 || "Choose an even number"))),
    twice: Schema.Array(Schema.Union([Schema.Literals(["a", "b"]), Schema.Literals(["b", "c"])])),
    city: Schema.String,
    stop: Schema.NullOr(Schema.String),
    mixed: Schema.Literals([1, "1"]),
    wish: Schema.Literals(["", "Sea"]),
    wishes: Schema.Array(Schema.Literals(["", "Sea"])),
    flags: Schema.Array(Schema.Boolean),
    pair: Schema.Array(Schema.Literals(["a", "b", "c"])).check(Schema.isMinLength(2))
  })

  const { Errors, Form, Input } = OmegaForm.init().make("TripForm", Trip)
  const elsewhere = page.getByRole("button", { name: "Reset" })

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
    even: 4,
    twice: [],
    city: "Rome",
    stop: null,
    mixed: 1,
    wish: "Sea",
    wishes: [],
    flags: [],
    pair: ["a", "b"]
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
    await expect.poll(() => container.querySelector("select[aria-busy]")).toBeNull()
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

  it("radio buttons, the default for a list, write the value, not its text", async () => {
    await mount((h) => Input(h, "size"))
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
    await mount((h) => Input(h, "size", { kind: "select" }))
    await userEvent.selectOptions(combobox("Size"), "2")
    await expect.poll(() => values.size).toBe(2)
  })

  it("the blank option and × empty a select, and × leaves the focus on it", async () => {
    await mount((h) => Input(h, "second", { kind: "select", options: countries }), { ...valid, second: "DE" })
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
    await mount((h) => Input(h, "country", { kind: "select", options: countries }), { ...valid, country: "FR" })
    await expect.element(combobox("Country")).toHaveDisplayValue("FR")
    await save.click()
    await expect.element(page.getByRole("alert")).toHaveTextContent("The form includes errorsCountry Choose from IT, DE, GR")
  })

  it("a readonly select can't be changed", async () => {
    await mount((h) => Input(h, "country", { kind: "select", attrs: { readonly: "" } }))
    await expect.element(combobox("Country")).toBeDisabled()
    await expect.element(page.getByRole("button", { name: "Clear Country" })).toBeDisabled()
  })

  it("several values, in the order of the options", async () => {
    await mount((h) => Input(h, "days", { kind: "multiple" }))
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
    await mount((h) => Input(h, "visited", { kind: "multiple", hint: "At least one" }), without("visited"))
    const visited = combobox("Visited")
    await expect.element(visited).toHaveAttribute("aria-required", "true")
    await save.click()
    await expect.element(visited).toHaveAttribute("aria-invalid", "true")
    expect(described(visited.element())).toEqual(["At least one", "Enter a value"])
  })

  it("an error on one item belongs to the field", async () => {
    await mount((h) => Input(h, "days", { kind: "multiple" }), { ...valid, days: ["mon", "sun"] })
    await expect.element(combobox("Days (optional)")).toHaveTextContent("mon, sun▾")
    await save.click()
    await expect.element(combobox("Days (optional)")).toHaveAttribute("aria-invalid", "true")
    await page.getByRole("link", { name: "Days" }).click()
    await expect.element(combobox("Days (optional)")).toHaveFocus()
  })

  const none: ReadonlyArray<{ readonly value: string; readonly label: string }> = []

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
    await userEvent.keyboard("{Enter}")
    // The kit closes the list on keyup, and settles its text once it is closed.
    await new Promise((resolve) => setTimeout(resolve, 300))
    await userEvent.keyboard("{Enter}")
    await expect.element(input).toHaveValue("xyz")
    await expect.element(page.getByText("No option matches")).toBeVisible()
    expect(sent).toEqual([])
    expect(page.getByRole("alert").element().textContent).toBe("")
  })

  it("Enter on text that matches nothing leaves the chips alone", async () => {
    await mount((h) => Input(h, "visited", { kind: "autocompletemultiple", options: countries }))
    const input = combobox("Visited")
    await input.fill("xyz")
    await expect.element(page.getByText("No option matches")).toBeVisible()
    await userEvent.keyboard("{Enter}")
    await new Promise((resolve) => setTimeout(resolve, 300))
    await userEvent.keyboard("{Enter}")
    await new Promise((resolve) => setTimeout(resolve, 300))
    await expect.element(input).toHaveValue("xyz")
    expect(values.visited).toEqual(["IT"])
    expect(sent).toEqual([])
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

  it("Escape closes a multiple autocomplete, and never takes out its chips", async () => {
    await mount((h) => Input(h, "visited", { kind: "autocompletemultiple", options: countries }))
    const input = combobox("Visited")
    await input.click()
    await expect.element(input).toHaveAttribute("aria-expanded", "true")
    await userEvent.keyboard("{Escape}")
    // The kit ignores Escape until the list is gone.
    await expect.element(option("Italy")).not.toBeInTheDocument()
    await userEvent.keyboard("{Escape}")
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(values.visited).toEqual(["IT"])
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

  it("tells 1 from the text 1", async () => {
    await mount((h) => Input(h, "mixed", { kind: "select", options: [{ value: 1, label: "Number" }, { value: "1", label: "Text" }] }))
    await userEvent.selectOptions(combobox("Mixed"), "Text")
    await expect.poll(() => values.mixed).toBe("1")
    await expect.element(combobox("Mixed")).toHaveDisplayValue("Text")
  })

  it("Enter submits after picking an option typed in full", async () => {
    await mount(country, without("country"))
    await combobox("Country").click()
    await userEvent.keyboard("Germany{Enter}")
    await expect.poll(() => values.country).toBe("DE")
    await expect.element(option("Germany")).not.toBeInTheDocument()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent.length).toBe(1)
  })

  const visited: Draw = (h) => Input(h, "visited", { kind: "autocompletemultiple", options: countries })

  it("a click elsewhere picks an option typed in full, after the ones picked before", async () => {
    await mount(visited, { ...valid, visited: ["GR", "IT"] })
    await combobox("Visited").click()
    // On one line, as with any styles: a chip on a new line would move the button from under the pointer.
    const style = document.createElement("style")
    style.textContent = "[data-combobox-chips] > * { display: inline-block }"
    document.head.append(style)
    await userEvent.keyboard("Germany")
    await save.click()
    style.remove()
    await expect.poll(() => values.visited).toEqual(["GR", "IT", "DE"])
    await expect.poll(() => sent).toEqual([{ ...valid, visited: ["GR", "IT", "DE"] }])
  })

  it("Escape drops an option typed in full", async () => {
    await mount(visited)
    await combobox("Visited").click()
    await userEvent.keyboard("Germany{Escape}")
    await userEvent.tab()
    await expect.element(elsewhere).toBeVisible()
    expect(values.visited).toEqual(["IT"])
  })

  it("the error on an item stays when the item moves", async () => {
    await mount((h) => Input(h, "days", { kind: "multiple" }), { ...valid, days: ["mon", "sun"] })
    const days = combobox("Days (optional)")
    await save.click()
    await expect.element(days).toHaveAttribute("aria-invalid", "true")
    await days.click()
    await option("mon").click()
    await expect.poll(() => values.days).toEqual(["sun"])
    await expect.element(days).toHaveAttribute("aria-invalid", "true")
    await option("sun").click()
    await expect.element(days).not.toHaveAttribute("aria-invalid")
  })

  it("validates several values on leaving the field, not on opening it", async () => {
    await mount((h) => Input(h, "pair", { kind: "multiple", validateOnBlur: true }))
    const pair = combobox("Pair")
    await pair.click()
    await option("a").click()
    await expect.poll(() => values.pair).toEqual(["b"])
    await expect.element(pair).not.toHaveAttribute("aria-invalid")
    await userEvent.tab()
    await expect.element(pair).toHaveAttribute("aria-invalid", "true")
    expect(described(pair.element())).toEqual(["Choose at least 2"])
  })

  it("a list of booleans offers yes and no", async () => {
    await mount((h) => Input(h, "flags", { kind: "multiple" }), { ...valid, flags: [true] })
    await expect.element(combobox("Flags (optional)")).toHaveTextContent("Yes▾")
  })

  it("options still to come leave the value on show", async () => {
    await mount((h) => Input(h, "city", { kind: "select", options: none }))
    await expect.element(combobox("City (optional)")).toHaveDisplayValue("Rome")
  })

  it("readonly chips can't be removed", async () => {
    await mount((h) => Input(h, "visited", { kind: "autocompletemultiple", options: countries, attrs: { readonly: "" } }))
    await expect.element(page.getByRole("button", { name: "Remove Italy" })).toBeDisabled()
  })

  it("Shift+Tab from the list goes back to the field without validating it", async () => {
    await mount((h) => Input(h, "pair", { kind: "multiple", validateOnBlur: true }))
    const pair = combobox("Pair")
    await pair.click()
    await option("a").click()
    await expect.poll(() => values.pair).toEqual(["b"])
    await userEvent.tab({ shift: true })
    await expect.element(pair).toHaveFocus()
    await expect.element(pair).not.toHaveAttribute("aria-invalid")
    await userEvent.tab()
    await expect.element(pair).toHaveAttribute("aria-invalid", "true")
  })

  it("× forgets an option typed in full", async () => {
    await mount(country)
    const input = combobox("Country")
    await input.fill("Germany")
    await page.getByRole("button", { name: "Clear Country" }).click()
    await expect.element(input).toHaveValue("")
    await expect.element(option("Italy")).toBeVisible()
    // The kit hears a press outside from the pointer event, before the blur.
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", isPrimary: true }))
    await expect.element(option("Italy")).not.toBeInTheDocument()
    expect(values.country).toBe(undefined)
  })

  it("an empty text can be an answer", async () => {
    await mount(
      (h) => Input(h, "wish", { kind: "select", options: [{ value: "", label: "No preference" }, { value: "Sea", label: "Sea" }] }),
      without("wish")
    )
    const wish = combobox("Wish")
    await userEvent.selectOptions(wish, "No preference")
    await expect.poll(() => values.wish).toBe("")
    await expect.element(wish).toHaveDisplayValue("No preference")
    await page.getByRole("button", { name: "Clear Wish" }).click()
    await expect.poll(() => values.wish).toBe(undefined)
  })

  it("an empty text chosen before stays on show without its option", async () => {
    await mount((h) => Input(h, "wish", { kind: "select", options: [{ value: "Sea", label: "Sea" }] }), { ...valid, wish: "" })
    await expect.element(combobox("Wish")).toHaveDisplayValue("Empty")
  })

  it("an empty text in a list stays on show without its option", async () => {
    const options = [{ value: "Sea", label: "Sea" }] as const
    await mount((h) => Input(h, "wishes", { kind: "multiple", options }), { ...valid, wishes: [""] })
    await expect.element(combobox("Wishes (optional)")).toHaveTextContent("Empty▾")
    await close()
    await mount((h) => Input(h, "wishes", { kind: "autocompletemultiple", options }), { ...valid, wishes: [""] })
    await expect.element(page.getByRole("button", { name: "Remove Empty" })).toBeVisible()
  })

  const radio = (name: string) => page.getByRole("radio", { name })
  const box = (name: string) => page.getByRole("checkbox", { name })

  it("optional radio buttons go back to no answer, from the keyboard too", async () => {
    await mount((h) => Input(h, "second", { options: countries }))
    const clear = page.getByRole("button", { name: "Clear Second" })
    await radio("Germany").click()
    await expect.poll(() => values.second).toBe("DE")
    await userEvent.tab()
    await expect.element(clear).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => values.second).toBe(null)
    await expect.element(radio("Germany")).not.toBeChecked()
    await expect.element(clear).not.toBeInTheDocument()
    await expect.element(page.getByRole("radiogroup", { name: "Second (optional)" })).toHaveFocus()
    expect(sent).toEqual([])
  })

  it("required radio buttons have no ×", async () => {
    await mount((h) => Input(h, "country"))
    await expect.element(radio("IT")).toBeChecked()
    expect(page.getByRole("button", { name: "Clear Country" }).query()).toBe(null)
  })

  it("readonly radio buttons and checkboxes can't be changed", async () => {
    await mount((h) => Input(h, "second", { attrs: { readonly: "" } }), { ...valid, second: "IT" })
    await expect.element(radio("IT")).toBeDisabled()
    await expect.element(page.getByRole("button", { name: "Clear Second" })).toBeDisabled()
    await mount((h) => Input(h, "days", { attrs: { readonly: "" } }))
    await expect.element(box("mon")).toBeDisabled()
  })

  it("radio buttons validate on leaving the group, not on moving inside it", async () => {
    await mount((h) => Input(h, "even", { validateOnBlur: true }))
    const group = page.getByRole("radiogroup", { name: "Even (optional)" })
    await radio("3").click()
    await userEvent.tab()
    await expect.element(page.getByRole("button", { name: "Clear Even" })).toHaveFocus()
    await expect.element(group).not.toHaveAttribute("aria-invalid")
    await userEvent.tab()
    await expect.element(group).toHaveAttribute("aria-invalid", "true")
  })

  it("checkboxes, the default for a list of values, write them in the order of the options", async () => {
    await mount((h) => Input(h, "days"))
    await expect.element(page.getByRole("group", { name: "Days (optional)" })).toBeVisible()
    await box("tue").click()
    await expect.poll(() => values.days).toEqual(["tue"])
    await box("mon").click()
    await expect.poll(() => values.days).toEqual(["mon", "tue"])
    await box("mon").click()
    await box("tue").click()
    await expect.poll(() => values.days).toEqual([])
  })

  it("checkboxes show their hint and error, and the summary leads to them", async () => {
    await mount((h) => Input(h, "visited", { hint: "At least one" }), without("visited"))
    const group = page.getByRole("group", { name: "Visited" })
    await expect.element(group).toBeVisible()
    expect(group.element().hasAttribute("aria-required")).toBe(false)
    await save.click()
    await expect.element(group).toHaveAttribute("aria-invalid", "true")
    expect(described(group.element())).toEqual(["At least one", "Enter a value"])
    await page.getByRole("link", { name: "Visited" }).click()
    await expect.element(group).toHaveFocus()
  })

  it("checkboxes validate on leaving the group, not on moving inside it", async () => {
    await mount((h) => Input(h, "pair", { validateOnBlur: true }))
    const group = page.getByRole("group", { name: "Pair" })
    await box("a").click()
    await expect.poll(() => values.pair).toEqual(["b"])
    await userEvent.tab()
    await expect.element(box("b")).toHaveFocus()
    await expect.element(group).not.toHaveAttribute("aria-invalid")
    await userEvent.tab()
    await userEvent.tab()
    await expect.element(group).toHaveAttribute("aria-invalid", "true")
  })

  it("checkboxes show a value that isn't among the options", async () => {
    await mount((h) => Input(h, "days"), { ...valid, days: ["sun"] })
    await expect.element(box("sun")).toBeChecked()
    await box("sun").click()
    await expect.poll(() => values.days).toEqual([])
    await expect.element(box("sun")).not.toBeInTheDocument()
    await expect.element(page.getByRole("group", { name: "Days (optional)" })).toHaveFocus()
  })

  it("a value two lists share is one option", async () => {
    await mount((h) => Input(h, "twice"))
    await box("b").click()
    await expect.poll(() => values.twice).toEqual(["b"])
    await box("b").click()
    await expect.poll(() => values.twice).toEqual([])
  })

  it("no × on an option that already stands for empty", async () => {
    const options = [{ value: "", label: "Anywhere" }, { value: "Rome", label: "Rome" }]
    const clear = page.getByRole("button", { name: "Clear City" })
    await mount((h) => Input(h, "city", { kind: "radio", options }))
    await clear.click()
    await expect.element(radio("Anywhere")).toBeChecked()
    await expect.element(clear).not.toBeInTheDocument()
    await close()
    await mount((h) => Input(h, "city", { kind: "select", options }))
    await clear.click()
    await expect.element(combobox("City (optional)")).toHaveDisplayValue("Anywhere")
    await expect.element(clear).not.toBeInTheDocument()
  })

  it("× empties a text that may be null, even from the option for empty text", async () => {
    const options = [{ value: "", label: "Anywhere" }, { value: "Rome", label: "Rome" }]
    await mount((h) => Input(h, "stop", { kind: "radio", options }), { ...valid, stop: "" })
    await expect.element(radio("Anywhere")).toBeChecked()
    await page.getByRole("button", { name: "Clear Stop" }).click()
    await expect.poll(() => values.stop).toBe(null)
    await expect.element(radio("Anywhere")).not.toBeChecked()
  })
}
