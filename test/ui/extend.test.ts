import { assert, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Fields = Schema.Struct({ text: Schema.NonEmptyString })

const marked = (mark: string) =>
  OmegaForm.renderer<string>((h, f) => f.wrap(f.control(h.input).attr("data-mark", mark)))

const section: OmegaForm.Wrapper = (h, _, control) => h.section(control)
const article: OmegaForm.Wrapper = (h, _, control) => h.article(control)
const wrong: OmegaForm.SummaryView = (h) => h.p.attr("data-mark", "wrong")

const mark = (name: string) => Locator.attr("data-mark", name)
const part = (name: string) => Locator.attr("data-omega-form", name)

/** One field, drawn by the renderer of `kind`. */
const pageOf = (form: Pick<typeof OmegaForm, "make">, kind?: string) => {
  const Made = form.make("MadeForm", Fields)
  // SAFETY: the types are in extend.types.ts. A name the form lacks warns and draws a text input.
  const options = kind === undefined ? undefined : { kind: kind as "string" }
  return Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Made.Form(h, {
        view: ({ root, submit }) =>
          root(h.form).children(
            options === undefined ? Made.Input(h, "text") : Made.Input(h, "text", options),
            Made.Errors(h),
            submit(h.button).children("Save")
          )
      })
  })
}

const mount = (form: Pick<typeof OmegaForm, "make">, kind?: string) => HtmlPlay.make(pageOf(form, kind), {})

const first = OmegaForm.init({
  wrapper: section,
  errors: wrong,
  classes: { input: "first", submit: "first" },
  inputs: { one: marked("one"), two: marked("two") }
})
const second = first.extend({ classes: { submit: "second" }, inputs: { two: marked("second"), three: marked("three") } })

it.live("make alone draws the same as init", () =>
  Effect.gen(function*() {
    const made = yield* HtmlServer.renderToHtml(pageOf(OmegaForm), {})
    const init = yield* HtmlServer.renderToHtml(pageOf(OmegaForm.init()), {})
    assert.include(made.html, `data-omega-form="label"`)
    assert.strictEqual(made.html, init.html)
  }))

layer(TestHost.layer(), { buildPerTest: true })("a base", (it) => {
  it.effect("gives its parts to the forms made with it", () =>
    Effect.gen(function*() {
      const play = yield* mount(first, "one")
      yield* play.expect(Locator.tag("section")).toHaveCount(1)
      yield* play.expect(mark("one")).toHaveCount(1)
      yield* play.expect(part("submit")).toHaveAttribute("class", "first")
      yield* play.click(part("submit"))
      yield* play.expect(mark("wrong")).toHaveCount(1)
    }))

  it.effect("keeps what a later one doesn't give", () =>
    Effect.gen(function*() {
      const play = yield* mount(second)
      yield* play.expect(Locator.tag("section")).toHaveCount(1)
      yield* play.expect(Locator.tag("input")).toHaveAttribute("class", "first")
      yield* play.click(part("submit"))
      yield* play.expect(mark("wrong")).toHaveCount(1)
      yield* (yield* mount(second, "one")).expect(mark("one")).toHaveCount(1)
    }))

  it.effect("gives way to a later one, key by key", () =>
    Effect.gen(function*() {
      const play = yield* mount(second, "two")
      yield* play.expect(mark("second")).toHaveCount(1)
      yield* play.expect(part("submit")).toHaveAttribute("class", "second")
      yield* (yield* mount(second, "three")).expect(mark("three")).toHaveCount(1)
      yield* (yield* mount(second.extend({ wrapper: article }))).expect(Locator.tag("article")).toHaveCount(1)
    }))

  it.effect("doesn't change when another one extends it", () =>
    Effect.gen(function*() {
      const play = yield* mount(first, "two")
      yield* play.expect(mark("two")).toHaveCount(1)
      yield* play.expect(part("submit")).toHaveAttribute("class", "first")
      yield* (yield* mount(OmegaForm)).expect(Locator.tag("section")).toHaveCount(0)
    }))

  it.effect("draws the default parts with the classes of every base", () =>
    Effect.gen(function*() {
      const play = yield* mount(OmegaForm.init({ classes: { label: "a" } }).extend({ classes: { field: "b" } }))
      yield* play.expect(part("label")).toHaveAttribute("class", "a")
      yield* play.expect(part("field")).toHaveAttribute("class", "b")
    }))

  it.effect("keeps the translations a later one doesn't change", () =>
    Effect.gen(function*() {
      const italian = OmegaForm.init({ trans: { "general.fields.text": "Testo", "validation.empty": "Scrivi qualcosa" } })
      const later = italian.extend({ trans: { "validation.empty": "Manca" } }).extend({ classes: { field: "b" } })
      const play = yield* mount(later)
      yield* play.expect(part("label")).toHaveText("Testo")
      yield* play.click(part("submit"))
      yield* play.expect(part("error")).toHaveText("Manca")
      const before = yield* mount(italian)
      yield* before.click(part("submit"))
      yield* before.expect(part("error")).toHaveText("Scrivi qualcosa")
    }))

  it.effect("reads options that are methods of a class", () =>
    Effect.gen(function*() {
      class Theme {
        wrapper(...[h, , control]: Parameters<OmegaForm.Wrapper>) {
          return h.section(control)
        }
      }
      yield* (yield* mount(OmegaForm.init(new Theme()))).expect(Locator.tag("section")).toHaveCount(1)
      yield* (yield* mount(OmegaForm.init().extend(new Theme()))).expect(Locator.tag("section")).toHaveCount(1)
    }))
})
