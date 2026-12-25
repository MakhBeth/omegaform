import { Effect, Exit, Scope } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeSaveHarness, type SaveHarness, type SaveSupplier } from "./contract.ts"

export type MountSupplier = (container: HTMLElement) => Effect.Effect<unknown, unknown, SaveSupplier | Scope.Scope>

const settled = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 40)))

export const runSupplierContractSuite = (title: string, mount: MountSupplier) => {
  describe(title, () => {
    let close = () => Promise.resolve()
    afterEach(() => close())

    const open = async (options: { readonly hold?: boolean } = {}): Promise<{
      readonly container: HTMLElement
      readonly harness: SaveHarness
    }> => {
      const container = document.createElement("div")
      document.body.append(container)
      const scope = Scope.makeUnsafe()
      const harness = makeSaveHarness(options)
      close = async () => {
        await Effect.runPromise(Scope.close(scope, Exit.void))
        container.remove()
      }
      await Effect.runPromise(
        mount(container).pipe(Effect.provide(harness.layer), Scope.provide(scope))
      )
      return { container, harness }
    }

    const emailInput = () => page.getByRole("textbox", { name: /^email$/i })
    const notesInput = () => page.getByRole("textbox", { name: /notes/i })
    const saveButton = () => page.getByRole("button", { name: /^save$/i })

    const topNameInput = (container: HTMLElement) => {
      const inputs = [...container.querySelectorAll<HTMLInputElement>("input")]
      const named = inputs.find((input) => {
        const label = container.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(input.id)}"]`)
        return label !== null && /^name$/i.test(label.textContent?.trim() ?? "") && input.closest("fieldset") === null
      })
      if (named === undefined) throw new Error("Top-level Name input with <label for> not found")
      return named
    }

    it("1. renders visible labels, initial values, and (optional) without asterisks", async () => {
      const { container } = await open()
      const name = topNameInput(container)
      expect(name.value).toBe("Ada")
      await expect.element(emailInput()).toBeVisible()
      const notes = notesInput()
      await expect.element(notes).toBeVisible()
      const notesEl = notes.element() as HTMLInputElement
      const notesLabel = container.querySelector(`label[for="${CSS.escape(notesEl.id)}"]`)?.textContent ?? ""
      expect(notesLabel.toLowerCase()).toContain("optional")
      const labels = [...container.querySelectorAll("label")].map((el) => el.textContent ?? "")
      expect(labels.some((text) => text.includes("*"))).toBe(false)
    })

    it("2. validates on submit, not while typing or blurring before first submit", async () => {
      const { container } = await open()
      await emailInput().click()
      await userEvent.keyboard("not-an-email")
      await notesInput().click()
      await settled()
      expect(container.querySelectorAll('[aria-invalid="true"]').length).toBe(0)
    })

    it("3. shows inline ARIA errors and an error summary before the submit button", async () => {
      const { container } = await open()
      await saveButton().click()
      await settled()

      const email = emailInput()
      await expect.element(email).toHaveAttribute("aria-invalid", "true")
      const emailEl = email.element() as HTMLInputElement
      const describedBy = emailEl.getAttribute("aria-describedby") ?? ""
      expect(describedBy.trim().length).toBeGreaterThan(0)
      const describedText = describedBy
        .split(/\s+/)
        .map((id) => container.querySelector(`#${CSS.escape(id)}`)?.textContent ?? "")
        .join(" ")
        .trim()
      expect(describedText.length).toBeGreaterThan(0)

      const link = container.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(emailEl.id)}"]`)
      expect(link).not.toBeNull()
      const submitEl = saveButton().element()
      expect(
        Boolean(link && (link.compareDocumentPosition(submitEl) & Node.DOCUMENT_POSITION_FOLLOWING))
      ).toBe(true)
    })

    it("4. moves focus to the error summary on failed submit and links jump to the control", async () => {
      const { container } = await open()
      await saveButton().click()
      await settled()

      const emailEl = emailInput().element() as HTMLInputElement
      const link = container.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(emailEl.id)}"]`)
      expect(link).not.toBeNull()
      expect(document.activeElement).not.toBe(saveButton().element())
      expect(document.activeElement?.contains(link)).toBe(true)

      link!.click()
      await settled()
      expect(document.activeElement).toBe(emailEl)
    })

    it("5. clears a visible error live as soon as the field is fixed", async () => {
      await open()
      await saveButton().click()
      await settled()
      await expect.element(emailInput()).toHaveAttribute("aria-invalid", "true")

      await emailInput().fill("ada@example.com")
      await settled()
      const invalid = emailInput().element().getAttribute("aria-invalid")
      expect(invalid === null || invalid === "false").toBe(true)
    })

    it("6. renders visible radio buttons (not a select) for tier", async () => {
      const { container } = await open()
      expect(container.querySelector("select")).toBeNull()
      const standard = page.getByRole("radio", { name: /standard/i })
      const priority = page.getByRole("radio", { name: /priority/i })
      await expect.element(standard).toBeVisible()
      await expect.element(priority).toBeVisible()
      await priority.click()
      await expect.element(priority).toBeChecked()
    })

    it("7. adds and removes contact rows cleanly and enforces minLength(1)", async () => {
      const { container, harness } = await open()
      const addButton = page.getByRole("button", { name: /add/i })
      await addButton.click()
      await settled()

      const phoneInputs = () => page.getByRole("textbox", { name: /phone/i }).elements() as Array<HTMLInputElement>
      expect(phoneInputs().length).toBe(2)

      await page.getByRole("textbox", { name: /phone/i }).nth(1).fill("555 0200")
      const removeButtons = page.getByRole("button", { name: /remove/i })
      await removeButtons.nth(0).click()
      await settled()

      expect(phoneInputs().length).toBe(1)
      expect(phoneInputs()[0]?.value).toBe("555 0200")

      // Remove the remaining row and verify minLength(1) blocks submit
      await page.getByRole("button", { name: /remove/i }).nth(0).click()
      await settled()
      expect(phoneInputs().length).toBe(0)

      await emailInput().fill("ada@example.com")
      await page.getByRole("radio", { name: /standard/i }).click()
      await page.getByRole("radio", { name: /card/i }).click()
      await page.getByRole("textbox", { name: /holder/i }).fill("Ada")
      await saveButton().click()
      await settled()
      expect(harness.calls()).toBe(0)
      expect(container.textContent).toMatch(/add|contact|at least/i)
    })

    it("8. switches tagged union payout branches between Card and Transfer", async () => {
      await open()
      await page.getByRole("radio", { name: /card/i }).click()
      await expect.element(page.getByRole("textbox", { name: /holder/i })).toBeVisible()
      expect(page.getByRole("textbox", { name: /iban/i }).elements().length).toBe(0)

      await page.getByRole("radio", { name: /transfer/i }).click()
      await expect.element(page.getByRole("textbox", { name: /iban/i })).toBeVisible()
      expect(page.getByRole("textbox", { name: /holder/i }).elements().length).toBe(0)
    })

    it("9. handles saving state: disabled fields, focusable aria-disabled submit, status text, no double submit", async () => {
      const { container, harness } = await open({ hold: true })
      await emailInput().fill("ada@example.com")
      await page.getByRole("radio", { name: /priority/i }).click()
      await page.getByRole("radio", { name: /card/i }).click()
      await page.getByRole("textbox", { name: /holder/i }).fill("Ada Lovelace")

      await saveButton().click()
      await settled()

      expect(harness.calls()).toBe(1)
      await expect.element(emailInput()).toBeDisabled()
      await expect.element(saveButton()).toHaveAttribute("aria-disabled", "true")
      expect((saveButton().element() as HTMLButtonElement).disabled).toBe(false)
      expect(container.querySelector('[role="status"]')?.textContent?.trim().length ?? 0).toBeGreaterThan(0)

      // Pressing again while saving does not trigger a second request
      await saveButton().click({ force: true })
      await settled()
      expect(harness.calls()).toBe(1)

      harness.release()
      await settled()
      expect(container.textContent).toContain("Saved Ada")
    })

    it("10. displays server rejections on the rejected field and clears them on edit", async () => {
      const { container } = await open()
      await emailInput().fill("taken@example.com")
      await page.getByRole("radio", { name: /standard/i }).click()
      await page.getByRole("radio", { name: /card/i }).click()
      await page.getByRole("textbox", { name: /holder/i }).fill("Ada")

      await saveButton().click()
      await settled()

      await expect.element(emailInput()).toHaveAttribute("aria-invalid", "true")
      expect(container.textContent).toContain("taken@example.com is already registered")

      await emailInput().fill("ada@example.com")
      await settled()
      const invalid = emailInput().element().getAttribute("aria-invalid")
      expect(invalid === null || invalid === "false").toBe(true)
    })

    it("11. decodes the typed Supplier payload and submits cleanly", async () => {
      const { container, harness } = await open()
      await emailInput().fill("ada@example.com")
      await page.getByRole("radio", { name: /priority/i }).click()
      await page.getByRole("radio", { name: /transfer/i }).click()
      await page.getByRole("textbox", { name: /iban/i }).fill("IT60X0542811101000000123456")

      await saveButton().click()
      await settled()

      expect(harness.calls()).toBe(1)
      expect(harness.last()).toEqual({
        name: "Ada",
        email: "ada@example.com",
        tier: "Priority",
        contacts: [{ name: "Ada", phone: "555 0100" }],
        payout: { _tag: "Transfer", iban: "IT60X0542811101000000123456" },
        notes: null
      })
      expect(container.textContent).toContain("Saved Ada")
    })

    it("12. submits on Enter from a single-line input", async () => {
      const { container, harness } = await open()
      await page.getByRole("radio", { name: /standard/i }).click()
      await page.getByRole("radio", { name: /card/i }).click()
      await page.getByRole("textbox", { name: /holder/i }).fill("Ada")
      await emailInput().fill("ada@example.com")
      await userEvent.keyboard("{Enter}")
      await settled()

      expect(harness.calls()).toBe(1)
      expect(container.textContent).toContain("Saved Ada")
    })
  })
}
