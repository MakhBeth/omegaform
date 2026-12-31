import { assert, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type * as Form from "../../src/Form.ts"
import type * as Input from "../../src/Input.ts"

interface Modules {
  readonly Form: Pick<typeof Form, "make">
  readonly Input: Pick<typeof Input, "email" | "make" | "number" | "text" | "withDefaults">
}

/** The three ways to call an input, for any form. */
export const tests = ({ Form, Input }: Modules) => {
  const Supplier = Schema.Struct({
    name: Schema.String.check(Schema.isMinLength(2)),
    email: Schema.String.check(Schema.isMinLength(2)),
    score: Schema.Finite
  })

  const SupplierForm = Form.make("SupplierForm", Supplier)
  const OtherForm = Form.make("OtherForm", Schema.Struct({ email: Schema.String }))

  const rating = Input.make<number>((h, field) =>
    field.wrap(
      field.control(h.input.attrs({ type: "range", "data-kind": "rating" }))
        .value(String(field.value ?? 0))
        .on("input", ({ value }) => field.change(Number(value)))
    )
  )

  // At the top of the module, before any form is on a page.
  const text = Input.text(SupplierForm, { validateOnBlur: true, attrs: { class: "wide", "data-from": "first" } })
  const requiredText = Input.withDefaults(text, { required: true, attrs: { "data-from": "second" } })
  const score = rating(SupplierForm)
  const email = Input.email("email", { label: "E-mail" })

  const Clicked = UiSchema.TaggedEnum({ Clicked: {} })

  /** A component of its own, further down than the view of the form. */
  const Deeper = Html.component({ name: "Deeper", model: Schema.Null, message: Clicked }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div(text("name", { label: "Name deeper down" }))
  })

  const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const

  const Twice = Html.component(page).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      h.main(
        ["one", "two"].map((id) =>
          SupplierForm(h, {
            key: id,
            view: ({ root, submit, values }) =>
              root(h.form.attr("id", id)).children(
                text("name"),
                Deeper(h, {}),
                submit(h.button).children(`Save ${id}`),
                h.p.attr("data-values", id).children(values.name ?? "")
              )
          })
        )
      )
  })

  const pageOf = (draw: () => Input.Drawn<"SupplierForm">) =>
    Html.component(page).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => SupplierForm(h, { view: ({ root }) => root(h.form).children(draw()) })
    })

  const input = Locator.tag("input")
  const valuesOf = (id: string) => Locator.attr("data-values", id)
  const inForm = (id: string, name: string) =>
    Locator.inside(Locator.attr("id", id), HtmlLocator.role("textbox", { name }))

  layer(TestHost.layer(), { buildPerTest: true })("an input bound at the top of a module", (it) => {
    it.effect("finds its own form when the same form is on the page twice", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Twice, {})
        yield* play.type(inForm("two", "Name"), "Ada")
        yield* play.expect(valuesOf("two")).toHaveText("Ada")
        yield* play.expect(valuesOf("one")).toHaveText("")
        yield* play.expect(inForm("one", "Name")).toHaveValue("")
        yield* play.click(HtmlLocator.role("button", { name: "Save one" }))
        yield* play.expect(inForm("one", "Name")).toHaveAttribute("aria-invalid", "true")
        yield* play.expect(inForm("two", "Name")).toHaveAttribute("aria-invalid", false)
      }))

    it.effect("finds it in a component further down", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Twice, {})
        yield* play.type(inForm("one", "Name deeper down"), "Bob")
        yield* play.expect(valuesOf("one")).toHaveText("Bob")
        yield* play.expect(valuesOf("two")).toHaveText("")
      }))
  })

  it.effect("the three calls draw the same field", () =>
    Effect.gen(function*() {
      const options = { label: "E-mail" }
      const calls = [
        () => Input.email(SupplierForm, "email", options),
        () => Input.email(SupplierForm)("email", options),
        () => Input.email("email", options)(SupplierForm)
      ]
      const drawn = yield* Effect.forEach(calls, (draw) => HtmlServer.renderToHtml(pageOf(draw), {}))
      assert.include(drawn[0]?.html, `type="email"`)
      assert.strictEqual(new Set(drawn.map(({ html }) => html)).size, 1)
    }))

  layer(TestHost.layer(), { buildPerTest: true })("the three calls", (it) => {
    it.effect("take the form from the view as well", () =>
      Effect.gen(function*() {
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            SupplierForm(h, {
              view: (form) =>
                form.root(h.form).children(Input.text(form, "name"), email(form), Input.number(form, { min: 1 })("score"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(input).toHaveCount(3)
      }))

    it.effect("take a field defined once to another form", () =>
      Effect.gen(function*() {
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) => OtherForm(h, { view: (form) => form.root(h.form).children(email(form)) })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(HtmlLocator.role("textbox", { name: "E-mail (optional)" })).toHaveCount(1)
      }))

    it.effect("work for an input of the app", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(() => score("score")), {})
        yield* play.type(Locator.attr("data-kind", "rating"), "4")
        yield* play.expect(Locator.attr("data-kind", "rating")).toHaveValue("4")
      }))
  })

  layer(TestHost.layer(), { buildPerTest: true })("defaults", (it) => {
    it.effect("reach every field of a bound input", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(() => text("name")), {})
        yield* play.expect(input).toHaveAttributes({ class: "wide", "data-from": "first" })
        yield* play.type(input, "x")
        yield* play.focus(input)
        yield* play.blur(input)
        yield* play.expect(input).toHaveAttribute("aria-invalid", "true")
      }))

    it.effect("give way to later ones, and those to the call", () =>
      Effect.gen(function*() {
        const later = yield* HtmlPlay.make(pageOf(() => requiredText("email")), {})
        yield* later.expect(input).toHaveAttributes({ class: "wide", "data-from": "second", "aria-required": "true" })
        const called = yield* HtmlPlay.make(
          pageOf(() => requiredText("email", { required: false, attrs: { "data-from": "call" } })),
          {}
        )
        yield* called.expect(input).toHaveAttributes({ class: "wide", "data-from": "call", "aria-required": false })
      }))

    it.effect("leave the input they extend as it was", () =>
      Effect.gen(function*() {
        const again = Input.withDefaults(requiredText, { hint: "Third" })
        yield* (yield* HtmlPlay.make(pageOf(() => again("email")), {})).expect(Locator.text("Third")).toHaveCount(1)
        const second = yield* HtmlPlay.make(pageOf(() => requiredText("email")), {})
        yield* second.expect(Locator.text("Third")).toHaveCount(0)
        yield* (yield* HtmlPlay.make(pageOf(() => text("email")), {})).expect(input).toHaveAttribute("data-from", "first")
      }))

    it.effect("extend an input before it has a form, in a pipe, and one of the app", () =>
      Effect.gen(function*() {
        const wide = Input.withDefaults(Input.text, { attrs: { class: "wide" } })
        const calls = [
          () => wide(SupplierForm)("name"),
          () => wide(SupplierForm, "name"),
          () => wide("name")(SupplierForm),
          () => Input.text(SupplierForm).pipe(Input.withDefaults({ attrs: { class: "wide" } }))("name"),
          () => Input.withDefaults(Input.text(SupplierForm), { attrs: { class: "wide" } })("name")
        ]
        for (const draw of calls) {
          yield* (yield* HtmlPlay.make(pageOf(draw), {})).expect(input).toHaveAttribute("class", "wide")
        }
        const hinted = Input.withDefaults(score, { hint: "From 1 to 5" })
        yield* (yield* HtmlPlay.make(pageOf(() => hinted("score")), {})).expect(Locator.text("From 1 to 5")).toHaveCount(1)
      }))
  })
}
