import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { text } from "node:stream/consumers"
import { chromium } from "playwright"
import { expect, it } from "vitest"
import type { OmegaForm } from "../../src/index.ts"
import { contactWith } from "./contact.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const { ContactForm, ContactPage } = contactWith(OmegaForm)
  const css = readFileSync(new URL("../../src/ui/omega-form.css", import.meta.url), "utf8")
  const template = `<!doctype html><html><head><style>${css}</style></head><body><div id="app"><!--app-html--></div></body></html>`

  /** An app with one page and one route. */
  const listen = async (saved: Array<string>) => {
    const draw = async (props: { readonly from?: OmegaForm.Posted }) =>
      HtmlServer.document(template, await Effect.runPromise(HtmlServer.renderToHtml(ContactPage, props)))
    const server = createServer((request, response) => {
      const answer = async () => {
        if (request.url === "/thanks") return response.end("Thank you")
        if (request.method !== "POST") return response.end(await draw({}))
        const posted = OmegaForm.read(ContactForm, new URLSearchParams(await text(request)))
        if (!posted.ok) return response.writeHead(422).end(await draw({ from: posted.state }))
        const { born, guests, name, news, notes, plan, size, topics } = posted.value
        saved.push(JSON.stringify([name, plan, size, topics, news, guests, born, notes]))
        return response.writeHead(303, { location: "/thanks" }).end()
      }
      void answer()
    })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    // SAFETY: a server that listens on a port has an address with that port.
    return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/contact` }
  }

  it("shows the errors and then saves, without JavaScript", async () => {
    const saved: Array<string> = []
    const { server, url } = await listen(saved)
    // `CHROMIUM` is for a system where the one Playwright downloads doesn't start.
    const executablePath = process.env["CHROMIUM"]
    const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
    try {
      const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 500, height: 600 } })
      page.setDefaultTimeout(5000)
      await page.goto(url)
      await page.getByLabel("Pro").check()
      await page.getByLabel("Size", { exact: true }).selectOption("M")
      await page.getByLabel("Bugs").check()
      await page.getByText("News", { exact: true }).click()
      await page.getByRole("textbox", { name: "Guests" }).fill("1,5")
      await page.getByLabel("Day").fill("31")
      await page.getByLabel("Month").fill("2")
      await page.getByLabel("Year").fill("2024")
      await page.getByLabel("Notes").fill("one\ntwo")
      await page.getByLabel("Password").fill("hunter2hunter2")
      await page.getByRole("button", { name: "Send" }).click()

      const summary = page.getByRole("alert")
      await summary.getByRole("link", { name: "Name" }).waitFor()
      expect(page.url()).toBe(url)
      expect(await summary.innerText()).toContain("Enter a day from 1 to 29")
      expect(await page.locator("[role=alert]:focus").count()).toBe(1)
      // Where it is once nothing moves.
      await page.waitForTimeout(500)
      const box = await summary.boundingBox()
      expect(box?.y).toBeGreaterThanOrEqual(0)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(600)
      expect(saved).toEqual([])
      expect(await page.getByLabel("Pro").isChecked()).toBe(true)
      expect(await page.getByLabel("Size", { exact: true }).inputValue()).toBe("M")
      expect(await page.getByLabel("Bugs").isChecked()).toBe(true)
      expect(await page.getByLabel("News").isChecked()).toBe(true)
      expect(await page.getByRole("textbox", { name: "Guests" }).inputValue()).toBe("1.5")
      expect(await page.getByLabel("Password").inputValue()).toBe("")
      expect(await page.content()).not.toContain("hunter2")

      await page.getByLabel("Name").fill("Ada")
      await page.getByLabel("Day").fill("29")
      await page.getByText("News", { exact: true }).click()
      await page.getByLabel("Password").fill("hunter2hunter2")
      await page.getByRole("button", { name: "Send" }).click()
      await page.getByText("Thank you").waitFor()
      expect(saved).toEqual([
        JSON.stringify(["Ada", "Pro", "M", ["Bugs"], false, 1.5, new Date("2024-02-29"), "one\ntwo"])
      ])
    } finally {
      await browser.close()
      server.close()
    }
  }, 30_000)
}
