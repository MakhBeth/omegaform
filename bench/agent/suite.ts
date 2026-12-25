import { Effect, Exit, Scope } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { SaveSupplier } from "./contract.ts"
import { makeSaveHarness, type SaveHarness, type SaveHarnessOptions } from "./harness.ts"

export type MountSupplier = (container: HTMLElement) => Effect.Effect<unknown, unknown, SaveSupplier | Scope.Scope>

const findLabelText = (container: HTMLElement, el: HTMLElement): string => {
  const id = el.getAttribute("id")
  if (id !== null && id !== "") {
    const explicit = container.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`)
    if (explicit !== null) return explicit.textContent?.trim() ?? ""
  }
  const wrapping = el.closest("label")
  if (wrapping !== null) return wrapping.textContent?.trim() ?? ""
  return el.getAttribute("aria-label")?.trim() ?? ""
}

const findTextboxes = (container: HTMLElement): Array<HTMLInputElement | HTMLTextAreaElement> =>
  [...container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea'
  )]

const isInsideContactFieldset = (el: HTMLElement): boolean => {
  let fs = el.closest("fieldset")
  while (fs !== null) {
    const legend = fs.querySelector(":scope > legend")?.textContent?.trim() ?? ""
    if (/contact/i.test(legend)) return true
    fs = fs.parentElement?.closest("fieldset") ?? null
  }
  return false
}

const findSupplierName = (container: HTMLElement): HTMLInputElement | HTMLTextAreaElement => {
  const found = findTextboxes(container).find((el) =>
    !isInsideContactFieldset(el) && /\bname\b/i.test(findLabelText(container, el))
  )
  if (found === undefined) throw new Error("Top-level supplier name textbox not found")
  return found
}

const findContactNames = (container: HTMLElement): Array<HTMLInputElement | HTMLTextAreaElement> =>
  findTextboxes(container).filter((el) =>
    isInsideContactFieldset(el) && /\bname\b/i.test(findLabelText(container, el))
  )

const findByLabel = (
  container: HTMLElement,
  pattern: RegExp,
  options: { readonly index?: number } = {}
): HTMLInputElement | HTMLTextAreaElement => {
  const matches = findTextboxes(container).filter((el) => pattern.test(findLabelText(container, el)))
  const found = matches[options.index ?? 0]
  if (found === undefined) throw new Error(`Textbox matching ${pattern} (index ${options.index ?? 0}) not found`)
  return found
}

const findRadio = (container: HTMLElement, pattern: RegExp): HTMLInputElement => {
  const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
  const found = radios.find((el) => pattern.test(findLabelText(container, el)) || pattern.test(el.value))
  if (found === undefined) throw new Error(`Radio matching ${pattern} not found`)
  return found
}

const findButtons = (container: HTMLElement, pattern: RegExp): Array<HTMLButtonElement> =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].filter((btn) =>
    pattern.test(btn.textContent?.trim() ?? "") || pattern.test(btn.getAttribute("aria-label") ?? "")
  )

const findSubmitButton = (container: HTMLElement): HTMLButtonElement => {
  const explicit = container.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (explicit !== null) return explicit
  const byText = findButtons(container, /\b(save|submit)\b/i)[0]
  if (byText !== undefined) return byText
  throw new Error("Submit button not found")
}

const setInput = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  await userEvent.click(el)
  await userEvent.clear(el)
  if (value !== "") await userEvent.type(el, value)
}

export const runSupplierContractSuite = (title: string, mount: MountSupplier) => {
  describe(title, () => {
    let cleanup: (() => Promise<void>) | undefined
    afterEach(async () => {
      const fn = cleanup
      cleanup = undefined
      if (fn !== undefined) await fn()
    })

    const open = async (options: SaveHarnessOptions = {}): Promise<{
      readonly container: HTMLElement
      readonly harness: SaveHarness
    }> => {
      const container = document.createElement("div")
      document.body.append(container)
      const scope = Scope.makeUnsafe()
      const harness = makeSaveHarness(options)
      cleanup = async () => {
        try {
          await Effect.runPromise(Scope.close(scope, Exit.void))
        } finally {
          container.remove()
        }
      }
      await Effect.runPromise(
        mount(container).pipe(Effect.provide(harness.layer), Scope.provide(scope))
      )
      return { container, harness }
    }

    // --- Core functionality & standard WCAG accessibility (7 checks) ---

    it("1. [core] renders visible associated labels with unique IDs and initial values", async () => {
      const { container } = await open()
      const name = findSupplierName(container)
      const email = findByLabel(container, /email/i)
      const notes = findByLabel(container, /notes/i)
      const contactPhone = findByLabel(container, /phone/i)

      expect(name.value).toBe("Ada")
      expect(contactPhone.value).toBe("555 0100")
      expect(email.offsetParent).not.toBeNull()
      expect(notes.offsetParent).not.toBeNull()

      const ids = findTextboxes(container).map((el) => el.id)
      expect(ids.every((id) => id.trim().length > 0)).toBe(true)
      expect(new Set(ids).size).toBe(ids.length)
    })

    it("2. [core] shows inline ARIA errors linked via aria-invalid and aria-describedby on invalid submit", async () => {
      const { container, harness } = await open()
      const email = findByLabel(container, /email/i)
      await setInput(email, "not-an-email")
      await userEvent.click(findSubmitButton(container))

      await expect.poll(() => email.getAttribute("aria-invalid")).toBe("true")
      const describedText = (email.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter((id) => id.length > 0)
        .map((id) => container.querySelector(`#${CSS.escape(id)}`)?.textContent?.trim() ?? "")
        .join(" ")
        .trim()
      expect(describedText.length).toBeGreaterThan(0)
      expect(harness.calls()).toBe(0)
    })

    it("3. [core] adds and removes contact rows preserving DOM identity and enforces minLength(1)", async () => {
      const { container, harness } = await open()
      const addButton = findButtons(container, /add/i)[0]
      expect(addButton).toBeDefined()
      await userEvent.click(addButton!)

      await expect.poll(() =>
        findTextboxes(container).filter((el) => /phone/i.test(findLabelText(container, el))).length
      ).toBe(2)

      const secondPhone = findByLabel(container, /phone/i, { index: 1 })
      await setInput(secondPhone, "555 0200")

      const removeButtons = findButtons(container, /remove/i)
      expect(removeButtons.length).toBe(2)
      await userEvent.click(removeButtons[0]!)

      await expect.poll(() =>
        findTextboxes(container).filter((el) => /phone/i.test(findLabelText(container, el))).length
      ).toBe(1)
      // Verify the surviving DOM node itself was preserved (stable row key, not index-shifted).
      expect(secondPhone.isConnected).toBe(true)
      expect(secondPhone.value).toBe("555 0200")

      // Remove remaining contact and verify minLength(1) blocks submission with visible error text.
      const lastRemove = findButtons(container, /remove/i)[0]
      expect(lastRemove).toBeDefined()
      await userEvent.click(lastRemove!)
      await expect.poll(() =>
        findTextboxes(container).filter((el) => /phone/i.test(findLabelText(container, el))).length
      ).toBe(0)

      await setInput(findByLabel(container, /email/i), "ada@example.com")
      const tierSelect = container.querySelector<HTMLSelectElement>("select")
      if (tierSelect !== null) {
        await userEvent.selectOptions(tierSelect, "Standard")
      } else {
        await userEvent.click(findRadio(container, /standard/i))
      }
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /holder/i), "Ada")
      await userEvent.click(findSubmitButton(container))

      await expect.poll(() => {
        const errorNodes = [...container.querySelectorAll('[role="alert"], [id*="error"], [data-omega-form="error"]')]
        const text = errorNodes.map((n) => n.textContent ?? "").join(" ")
        return /contact|at least|1|add/i.test(text) && text.trim().length > 0
      }).toBe(true)
      expect(harness.calls()).toBe(0)
    })

    it("4. [core] switches tagged union payout branches between Card and Transfer", async () => {
      const { container } = await open()
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      expect(findTextboxes(container).some((el) => /iban/i.test(findLabelText(container, el)))).toBe(false)

      await userEvent.click(findRadio(container, /transfer/i))
      await expect.poll(() => findTextboxes(container).some((el) => /iban/i.test(findLabelText(container, el)))).toBe(true)
      expect(findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(false)
    })

    it("5. [core] displays server rejections and clears stale confirmation and edited field errors", async () => {
      const { container, harness } = await open({
        rejectEmail: "dup@example.com",
        confirmationPrefix: "SavedOK"
      })
      const email = findByLabel(container, /email/i)
      await setInput(email, "ada@example.com")
      const tierSelect = container.querySelector<HTMLSelectElement>("select")
      if (tierSelect !== null) await userEvent.selectOptions(tierSelect, "Standard")
      else await userEvent.click(findRadio(container, /standard/i))
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /holder/i), "Ada")
      await userEvent.click(findSubmitButton(container))

      await harness.waitForCall(1)
      await expect.poll(() => container.textContent ?? "").toContain("SavedOK: Ada")

      // Now submit a server-rejected email: stale confirmation must clear, both general & field rejections must appear.
      await setInput(email, "dup@example.com")
      await userEvent.click(findSubmitButton(container))
      await harness.waitForCall(2)

      await expect.poll(() => email.getAttribute("aria-invalid")).toBe("true")
      await expect.poll(() => container.textContent ?? "").toContain("dup@example.com is already registered")
      expect(container.textContent).toContain("Supplier could not be saved")
      expect(container.textContent).not.toContain("SavedOK: Ada")

      // Editing email clears the server error and its text.
      await setInput(email, "fresh@example.com")
      await expect.poll(() => {
        const inv = email.getAttribute("aria-invalid")
        return inv === null || inv === "false"
      }).toBe(true)
      expect(container.textContent).not.toContain("dup@example.com is already registered")
    })

    it("6. [core] decodes and submits modified Supplier payloads across Transfer and Card branches", async () => {
      const { container, harness } = await open({ confirmationPrefix: "Ticket" })

      // First submit: Transfer with notes omitted -> null
      await setInput(findByLabel(container, /email/i), "ada@example.com")
      const tierSelect = container.querySelector<HTMLSelectElement>("select")
      if (tierSelect !== null) await userEvent.selectOptions(tierSelect, "Priority")
      else await userEvent.click(findRadio(container, /priority/i))
      await userEvent.click(findRadio(container, /transfer/i))
      await expect.poll(() => findTextboxes(container).some((el) => /iban/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /iban/i), "IT60X0542811101000000123456")
      await userEvent.click(findSubmitButton(container))

      await harness.waitForCall(1)
      expect(harness.last()).toEqual({
        name: "Ada",
        email: "ada@example.com",
        tier: "Priority",
        contacts: [{ name: "Ada", phone: "555 0100" }],
        payout: { _tag: "Transfer", iban: "IT60X0542811101000000123456" },
        notes: null
      })
      await expect.poll(() => container.textContent ?? "").toContain("Ticket: Ada")

      // Second submit: modified name, 2nd contact added, non-empty notes, Card payout
      await setInput(findSupplierName(container), "Grace")
      const addButton = findButtons(container, /add/i)[0]
      expect(addButton).toBeDefined()
      await userEvent.click(addButton!)
      await expect.poll(() =>
        findTextboxes(container).filter((el) => /phone/i.test(findLabelText(container, el))).length
      ).toBe(2)
      const contactNames = findContactNames(container)
      expect(contactNames[1]).toBeDefined()
      await setInput(contactNames[1]!, "Grace")
      await setInput(findByLabel(container, /phone/i, { index: 1 }), "555 0200")
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /holder/i), "Grace Hopper")
      await setInput(findByLabel(container, /notes/i), "VIP supplier")
      await userEvent.click(findSubmitButton(container))

      await harness.waitForCall(2)
      expect(harness.last()).toEqual({
        name: "Grace",
        email: "ada@example.com",
        tier: "Priority",
        contacts: [
          { name: "Ada", phone: "555 0100" },
          { name: "Grace", phone: "555 0200" }
        ],
        payout: { _tag: "Card", holder: "Grace Hopper" },
        notes: "VIP supplier"
      })
      await expect.poll(() => container.textContent ?? "").toContain("Ticket: Grace")
    })

    it("7. [core] submits on Enter from a single-line input", async () => {
      const { container, harness } = await open({ confirmationPrefix: "EnterOK" })
      const tierSelect = container.querySelector<HTMLSelectElement>("select")
      if (tierSelect !== null) await userEvent.selectOptions(tierSelect, "Standard")
      else await userEvent.click(findRadio(container, /standard/i))
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /holder/i), "Ada")
      const email = findByLabel(container, /email/i)
      await setInput(email, "ada@example.com")
      await userEvent.keyboard("{Enter}")

      await harness.waitForCall(1)
      await expect.poll(() => container.textContent ?? "").toContain("EnterOK: Ada")
    })

    // --- OmegaForm UX contract conventions (6 checks) ---

    it("8. [ux] marks optional fields with (optional) and uses no asterisks on required labels", async () => {
      const { container } = await open()
      const notes = findByLabel(container, /notes/i)
      expect(findLabelText(container, notes).toLowerCase()).toContain("(optional)")
      const labels = [...container.querySelectorAll("label")].map((el) => el.textContent ?? "")
      expect(labels.some((text) => text.includes("*"))).toBe(false)
    })

    it("9. [ux] validates on submit rather than while typing or blurring before first submit", async () => {
      const { container } = await open()
      const email = findByLabel(container, /email/i)
      const notes = findByLabel(container, /notes/i)
      const initialDescribedBy = email.getAttribute("aria-describedby") ?? ""
      await setInput(email, "not-an-email")
      await userEvent.click(notes)

      expect(container.querySelectorAll('[aria-invalid="true"]').length).toBe(0)
      expect(email.getAttribute("aria-describedby") ?? "").toBe(initialDescribedBy)
    })

    it("10. [ux] renders visible radio buttons rather than a select for tier", async () => {
      const { container } = await open()
      expect(container.querySelector("select")).toBeNull()
      const standard = findRadio(container, /standard/i)
      const priority = findRadio(container, /priority/i)
      await userEvent.click(priority)
      expect(priority.checked).toBe(true)
      expect(standard.checked).toBe(false)
    })

    it("11. [ux] shows an error summary immediately before submit, moves focus to it, and navigates via keyboard", async () => {
      const { container } = await open()
      const form = container.querySelector("form")
      expect(form).not.toBeNull()
      const submit = findSubmitButton(container)
      await userEvent.click(submit)

      const email = findByLabel(container, /email/i)
      await expect.poll(() => container.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(email.id)}"]`)).not.toBeNull()
      const link = container.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(email.id)}"]`)!

      await expect.poll(() => {
        const active = document.activeElement
        return active !== null
          && active !== document.body
          && active !== document.documentElement
          && active.tagName !== "FORM"
          && active !== submit
          && active.contains(link)
      }).toBe(true)

      const summary = document.activeElement as HTMLElement
      // Summary must live inside the form, precede submit, and have no editable form controls between it and submit.
      expect(form!.contains(summary)).toBe(true)
      expect(Boolean(summary.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
      const controls = [...form!.querySelectorAll<HTMLElement>("input, textarea, select")]
      const intervening = controls.filter((ctrl) =>
        Boolean(summary.compareDocumentPosition(ctrl) & Node.DOCUMENT_POSITION_FOLLOWING)
        && Boolean(ctrl.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
      expect(intervening.length).toBe(0)

      link.focus()
      await userEvent.keyboard("{Enter}")
      await expect.poll(() => document.activeElement).toBe(email)
    })

    it("12. [ux] clears a visible error live as soon as the field is fixed", async () => {
      const { container } = await open()
      const email = findByLabel(container, /email/i)
      await userEvent.click(findSubmitButton(container))
      await expect.poll(() => email.getAttribute("aria-invalid")).toBe("true")

      await setInput(email, "ada@example.com")
      await expect.poll(() => {
        const inv = email.getAttribute("aria-invalid")
        return inv === null || inv === "false"
      }).toBe(true)
    })

    it("13. [ux] keeps submit focusable with aria-disabled while disabling fields, blocks double submit, and announces saving", async () => {
      const { container, harness } = await open({ hold: true, confirmationPrefix: "HoldOK" })
      const name = findSupplierName(container)
      const email = findByLabel(container, /email/i)
      await setInput(email, "ada@example.com")
      await userEvent.click(findRadio(container, /priority/i))
      await userEvent.click(findRadio(container, /card/i))
      await expect.poll(() => findTextboxes(container).some((el) => /holder/i.test(findLabelText(container, el)))).toBe(true)
      await setInput(findByLabel(container, /holder/i), "Ada Lovelace")

      // Capture the submit button before clicking so changing label text to "Saving..." does not break lookup.
      const submit = findSubmitButton(container)
      await userEvent.click(submit)
      await harness.waitForCall(1)

      await expect.poll(() => email.matches(":disabled")).toBe(true)
      expect(name.matches(":disabled")).toBe(true)
      expect(submit.getAttribute("aria-disabled")).toBe("true")
      expect(submit.matches(":disabled")).toBe(false)
      submit.focus()
      expect(document.activeElement).toBe(submit)

      await expect.poll(() => {
        const statuses = [...container.querySelectorAll('[role="status"], [aria-live]')]
        return statuses.map((el) => el.textContent ?? "").join(" ")
      }).toMatch(/saving/i)

      // Forced click while saving must not trigger a second request (checked both before and after release).
      submit.click()
      expect(harness.calls()).toBe(1)

      harness.release()
      await expect.poll(() => container.textContent ?? "").toContain("HoldOK: Ada")
      expect(harness.calls()).toBe(1)
    })
  })
}
