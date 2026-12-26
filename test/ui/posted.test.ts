import { assert, it } from "@effect/vitest"
import { Effect, Option, Redacted, type Schema } from "effect"
import { HtmlServer } from "effect/ui/html"
import { fromJson, toJson } from "../../src/core/json.ts"
import { OmegaForm } from "../../src/index.ts"
import { ContactForm, ContactPage } from "./contact.ts"

const wrong = new URLSearchParams(
  "token=abc&name=&plan=&plan=Pro&size=M&topics=&topics=Bugs&news=false&news=true&guests=1,&born.day=31&born.month=2"
  + "&born.year=2024&notes=%3Cb%3E%0D%0Abye&password=hunter2hunter2"
)

it.effect("draws a posted form with what was typed and the errors", () =>
  Effect.gen(function*() {
    const { state } = OmegaForm.read(ContactForm, wrong)
    const page = yield* HtmlServer.renderToHtml(ContactPage, { from: state })
    const inputs = page.html.match(/<(?:input|option|textarea)[^>]*>/g) ?? []
    const has = (...parts: ReadonlyArray<string>) =>
      assert.isTrue(inputs.some((tag) => parts.every((part) => tag.includes(part))), parts.join(" "))
    has("value=\"Pro\"", "checked")
    has("value=\"M\"", "selected")
    has("value=\"Bugs\"", "checked")
    has("name=\"news\"", "value=\"true\"", "checked")
    has("name=\"guests\"", "value=\"1,\"", "aria-invalid=\"true\"")
    has("name=\"born.day\"", "value=\"31\"", "aria-invalid=\"true\"")
    has("name=\"name\"", "aria-invalid=\"true\"")
    assert.include(page.html, "&lt;b&gt;\nbye")
    assert.include(page.html, "Enter a day from 1 to 29")
    assert.include(page.html, "The form includes errors")
    assert.match(page.html, /role="alert"[^>]* autofocus/)
    assert.include(page.html, "Enter it again")
    assert.notInclude(page.html + JSON.stringify(page.state), "hunter2")
    assert.deepStrictEqual(page.failures, [])
    assert.deepStrictEqual(page.state["~deferred"] ?? [], [])
  }))

it.effect("draws the errors found after reading", () =>
  Effect.gen(function*() {
    const { state } = OmegaForm.read(ContactForm, wrong)
    const from = { ...state, rejected: [{ path: "notes", message: "Too rude" }, { path: "", message: "Try tomorrow" }] }
    const { html } = yield* HtmlServer.renderToHtml(ContactPage, { from })
    assert.include(html, "Too rude")
    assert.include(html, "Try tomorrow")
  }))

it.effect("doesn't focus the summary of a form nobody sent", () =>
  Effect.gen(function*() {
    assert.notInclude((yield* HtmlServer.renderToHtml(ContactPage, {})).html, "autofocus")
  }))

it.effect("sends no state for a form with a secret in `initial`", () =>
  Effect.gen(function*() {
    const page = yield* HtmlServer.renderToHtml(ContactPage, { initial: { password: Redacted.make("hunter2") } })
    assert.notInclude(JSON.stringify(page.state), "hunter2")
  }))

it("says as JSON everything a draft holds, except a file", () => {
  const draft = { a: undefined, b: null, c: 12n, d: new Date(0), e: ["", undefined, 1.5], f: { g: false } }
  const json = Option.getOrThrow(toJson(draft))
  // SAFETY: it was JSON before.
  assert.deepStrictEqual(fromJson(JSON.parse(JSON.stringify(json)) as Schema.Json), draft)
  assert.isTrue(Option.isNone(toJson({ a: [new File([], "x")] })))
  assert.isTrue(Option.isNone(toJson({ a: { "~": "undefined", text: "" } })))
})
