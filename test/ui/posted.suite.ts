import { assert, it } from "@effect/vitest"
import { Effect, Option, Redacted, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { fromJson, toJson } from "../../src/core/json.ts"
import type { OmegaForm } from "../../src/index.ts"
import { contactWith } from "./contact.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const { ContactForm, ContactPage } = contactWith(OmegaForm)
  const wrong = new URLSearchParams(
    "token=abc&name=&plan=&plan=Pro&size=M&topics=&topics=Bugs&news=on&news.box=&guests=1,&born.day=31&born.month=2"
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
      has("name=\"news\"", "checked")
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

  const Plain = Schema.Struct({
    name: Schema.NonEmptyString,
    password: Schema.String,
    pin: Schema.Finite,
    code: Schema.String
  })
  const PlainForm = OmegaForm.init().make("PlainForm", Plain)
  const PlainPage = Html.component({
    name: "PlainPage",
    props: Schema.Struct({
      initial: Schema.optional(Plain),
      from: Schema.optional(Schema.declare((_): _ is OmegaForm.Posted => true))
    }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      PlainForm.Form(h, {
        props: h.props,
        view: ({ root }) =>
          root(h.form).children(
            PlainForm.Input(h, "name"),
            PlainForm.Input(h, "password", { kind: "password" }),
            PlainForm.Input(h, "pin", { attrs: { type: "password" } }),
            PlainForm.Input(h, "code", { kind: "password", attrs: { disabled: "" } }),
            PlainForm.Errors(h)
          )
      })
  })

  /** The names and values the browser would send for a page nobody touched, in the order of the page. */
  const sentBy = (html: string) =>
    (html.match(/<input[^>]*>/g) ?? []).flatMap((tag) => {
      const [name, value = ""] = [/ name="([^"]*)"/.exec(tag)?.[1], / value="([^"]*)"/.exec(tag)?.[1]]
      return name === undefined || / disabled[ >]/.test(tag) ? [] : [[name, value] as const]
    })

  it.effect("never sends back a password the schema calls plain text", () =>
    Effect.gen(function*() {
      const initial = { name: "", password: "", pin: 0, code: "hunter2-code" }
      const first = yield* HtmlServer.renderToHtml(PlainPage, { initial })
      const typed = new Map([["password", "hunter2-word"], ["pin", "hunter2-pin"]])
      const data = sentBy(first.html).map(([name, value]) => [name, typed.get(name) ?? value] as const)
      const posted = OmegaForm.read(PlainForm, data, { initial })
      assert.isFalse(posted.ok)
      assert.notInclude(JSON.stringify(posted.state), "hunter2")
      const again = yield* HtmlServer.renderToHtml(PlainPage, { from: posted.state })
      assert.notInclude(again.html, "hunter2")
      assert.notInclude(HtmlServer.serializeState(again.state), "hunter2")
      assert.property(again.state, "/PlainPage/PlainForm[]")
      assert.include(again.html, "Enter it again")
      assert.include(again.html, "Enter a number")
    }))

  it.effect("saves a password the schema calls plain text", () =>
    Effect.sync(() => {
      const posted = OmegaForm.read(PlainForm, [
        ...new URLSearchParams("name=Ada&password=hunter2&password.secret=&pin=12&pin.secret=&code=&code.secret=")
      ])
      assert.deepStrictEqual(posted.ok && posted.value, { name: "Ada", password: "hunter2", pin: 12, code: "" })
      assert.notInclude(JSON.stringify(posted.state), "hunter2")
    }))

  it.effect("doesn't focus the summary of a form nobody sent", () =>
    Effect.gen(function*() {
      assert.notInclude((yield* HtmlServer.renderToHtml(ContactPage, {})).html, "autofocus")
    }))

  it.effect("sends the state of a form with a secret in `initial`", () =>
    Effect.gen(function*() {
      const page = yield* HtmlServer.renderToHtml(ContactPage, { initial: { password: Redacted.make("hunter2") } })
      assert.deepStrictEqual(page.state["~deferred"] ?? [], [])
      assert.property(page.state, "/ContactPage/ContactForm[]")
    }))

  const Chips = Schema.Struct({ chips: Schema.Array(Schema.Literals(["x", "y"])) })
  const ChipsForm = OmegaForm.init().make("ChipsForm", Chips)
  const ChipsPage = Html.component({
    name: "ChipsPage",
    props: Schema.Struct({ kind: Schema.Literals(["autocompletemultiple", "multiple"]) }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      ChipsForm.Form(h, {
        props: { initial: { chips: ["x"] } },
        view: ({ root }) => root(h.form).children(ChipsForm.Input(h, "chips", { kind: h.props.kind, attrs: { readonly: "" } }))
      })
  })

  it.effect("keeps the values of a readonly list", () =>
    Effect.gen(function*() {
      for (const kind of ["autocompletemultiple", "multiple"] as const) {
        const { html } = yield* HtmlServer.renderToHtml(ChipsPage, { kind })
        const posted = OmegaForm.read(ChipsForm, sentBy(html))
        assert.deepStrictEqual(posted.ok && posted.value, { chips: ["x"] }, kind)
      }
    }))

  const Answer = Schema.Struct({
    reply: Schema.Union([
      Schema.TaggedStruct("Consent", { answer: Schema.Boolean }),
      Schema.TaggedStruct("Comment", { answer: Schema.NonEmptyString })
    ])
  })
  const AnswerForm = OmegaForm.init().make("AnswerForm", Answer)
  const AnswerPage = Html.component({
    name: "AnswerPage",
    props: Schema.Struct({ from: Schema.optional(Schema.declare((_): _ is OmegaForm.Posted => true)) }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      AnswerForm.Form(h, {
        props: { initial: { reply: { _tag: "Consent", answer: true } }, ...h.props },
        view: ({ root }) => root(h.form).children(AnswerForm.AutoGen(h))
      })
  })

  it.effect("asks for the fields of another branch, and then saves them", () =>
    Effect.gen(function*() {
      const first = yield* HtmlServer.renderToHtml(AnswerPage, {})
      assert.include(first.html, "name=\"reply._tag.drawn\" value=\"Consent\"")
      const left = OmegaForm.read(
        AnswerForm,
        new URLSearchParams("reply._tag=&reply._tag=Comment&reply._tag.drawn=Consent&reply.answer=on&reply.answer.box=")
      )
      assert.isFalse(left.ok)
      const second = yield* HtmlServer.renderToHtml(AnswerPage, { from: left.state })
      assert.include(second.html, "name=\"reply._tag.drawn\" value=\"Comment\"")
      assert.notInclude(second.html, "value=\"on\"")
      const sent = new URLSearchParams("reply._tag=&reply._tag=Comment&reply._tag.drawn=Comment&reply.answer=Hi")
      const posted = OmegaForm.read(AnswerForm, sent)
      assert.deepStrictEqual(posted.ok && posted.value, { reply: { _tag: "Comment", answer: "Hi" } })
    }))

  it("says as JSON everything a draft holds, except a file", () => {
    const draft = { a: undefined, b: null, c: 12n, d: new Date(0), e: ["", undefined, 1.5], f: { g: false } }
    const json = Option.getOrThrow(toJson(draft))
    // SAFETY: it was JSON before.
    assert.deepStrictEqual(fromJson(JSON.parse(JSON.stringify(json)) as Schema.Json), draft)
    assert.isTrue(Option.isNone(toJson({ a: [new File([], "x")] })))
    assert.isTrue(Option.isNone(toJson({ a: { "~": "undefined", text: "" } })))
  })
}
