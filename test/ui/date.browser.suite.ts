import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { cdp, page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

/** Dates and times in a browser. */
export const tests = ({ OmegaForm }: Subject) => {
  const form = OmegaForm.init()
  const BornForm = form.make("BornForm", Schema.Struct({ born: Schema.DateFromString }))

  const TimeForm = form.make("TimeForm", Schema.Struct({ at: Schema.String }))

  const sent: Array<unknown> = []
  const shell = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown })
  const update = ($: { readonly model: null }, value: unknown) => {
    sent.push(value)
    return $.model
  }

  const pageOf = ({ summary = false, validateOnBlur = false } = {}) =>
    shell.make({
      init: () => null,
      update,
      view: (h) =>
        BornForm.Form(h, {
          onEmit: { Submitted: ({ value }) => value },
          view: ({ root, submit }) =>
            root(h.form).children(
              BornForm.Input(h, "born", { validateOnBlur }),
              summary ? BornForm.Errors(h) : null,
              submit(h.button).children("Save")
            )
        })
    })

  const TimePage = shell.make({
    init: () => null,
    update,
    view: (h) =>
      TimeForm.Form(h, {
        onEmit: { Submitted: ({ value }) => value },
        view: ({ root, submit }) =>
          root(h.form).children(TimeForm.Input(h, "at", { kind: "time" }), submit(h.button).children("Save"))
      })
  })

  let close = () => Promise.resolve()
  afterEach(async () => {
    await close()
    sent.length = 0
  })

  const mount = async (component: ReturnType<typeof pageOf> | typeof TimePage) => {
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
    const locator = page.getByRole("textbox", { name, exact: true })
    await expect.element(locator).toBeVisible()
    // SAFETY: a textbox drawn by OmegaForm here is an input.
    return { locator, input: locator.element() as HTMLInputElement }
  }

  const parts = async () => [await textbox("Day"), await textbox("Month"), await textbox("Year")] as const
  const save = page.getByRole("button", { name: "Save" })
  const born = (text: string) => [{ born: new Date(text) }]

  it("keeps three parts written in one task", async () => {
    await mount(pageOf())
    const fields = await parts()
    const texts = ["05", "03", "2026"]
    for (const [index, { input }] of fields.entries()) {
      input.value = texts[index]!
      input.dispatchEvent(new InputEvent("input", { bubbles: true }))
    }
    for (const [index, { locator }] of fields.entries()) await expect.element(locator).toHaveValue(texts[index])
    await save.click()
    await expect.poll(() => sent).toEqual(born("2026-03-05"))
  })

  it("leaves the focus where people type", async () => {
    await mount(pageOf())
    const [day] = await parts()
    day.input.focus()
    await userEvent.keyboard("05")
    await expect.element(day.locator).toHaveValue("05")
    expect(document.activeElement).toBe(day.input)
  })

  const leads = (summary: boolean) =>
    it(`leads to the part to fix ${summary ? "from the summary" : "after a failed submit"}`, async () => {
      await mount(pageOf({ summary }))
      const [day, month, year] = await parts()
      await day.locator.fill("5")
      await month.locator.fill("3")
      await save.click()
      if (summary) await page.getByRole("link").click()
      await expect.poll(() => document.activeElement).toBe(year.input)
    })
  leads(false)

  it("Enter in a part submits", async () => {
    await mount(pageOf())
    const [day, month, year] = await parts()
    await day.locator.fill("5")
    await month.locator.fill("3")
    await year.locator.fill("2026")
    month.input.focus()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent).toEqual(born("2026-03-05"))
  })

  /** Writes "4" as an input method does, with an Enter that confirms it. */
  const compose = async () => {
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
  }

  it("Enter that confirms a composition doesn't submit", async () => {
    await mount(pageOf())
    const [day, month, year] = await parts()
    await month.locator.fill("3")
    await year.locator.fill("2026")
    day.input.focus()
    await compose()
    await expect.element(day.locator).toHaveValue("4")
    expect(sent).toEqual([])
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent).toEqual(born("2026-03-04"))
  })

  it("validates on leaving the group, not a part", async () => {
    await mount(pageOf({ validateOnBlur: true }))
    const [day, month] = await parts()
    await day.locator.fill("5")
    await userEvent.keyboard("{Tab}")
    await expect.poll(() => document.activeElement).toBe(month.input)
    await new Promise(requestAnimationFrame)
    expect(day.input.closest("form")?.textContent).not.toContain("Enter the month")
    save.element().focus()
    await expect.element(page.getByText("Enter the month and the year")).toBeVisible()
  })

  it("a click on Save counts, also when leaving the last field draws an error above it", async () => {
    await mount(pageOf({ validateOnBlur: true }))
    const [day, month] = await parts()
    await day.locator.fill("5")
    // As long as a person holds the button down.
    await save.click({ delay: 100 })
    await expect.element(month.locator).toHaveFocus()
    await expect.element(page.getByText("Enter the month and the year")).toBeVisible()
  })

  it("Enter submits a time, and not while it confirms a composition", async () => {
    await mount(TimePage)
    const { input, locator } = await textbox("At (optional)")
    input.focus()
    await compose()
    await expect.element(locator).toHaveValue("4")
    expect(sent).toEqual([])
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent).toEqual([{ at: "04:00" }])
  })

  /** Only for forms with a summary. */
  return { summary: () => leads(true) }
}
