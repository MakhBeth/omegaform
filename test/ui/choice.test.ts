import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const

let drawn = 0
const counted = OmegaForm.renderer<OmegaForm.Choice>((h, f) => {
  drawn++
  return f.wrap(f.control(h.input).value(f.options.map(({ label }) => label).join()))
})

const Trip = Schema.Struct({
  name: Schema.String,
  size: Schema.Literals(["s", "m"]),
  answer: Schema.Literals([true, false]),
  visited: Schema.NullOr(Schema.Array(Schema.Literals(["IT", "DE"]))),
  second: Schema.NullOr(Schema.Literals(["IT", "DE"]))
})
const { Errors, Form, Input } = OmegaForm.init({
  inputs: { counted },
  trans: { "form.yes": "Sì", "form.clear": ({ label }) => `Svuota ${label}` }
}).make("TripForm", Trip)

layer(TestHost.layer(), { buildPerTest: true })("choices", (it) => {
  it.effect("an edit elsewhere doesn't draw a field with options again", () =>
    Effect.gen(function*() {
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Form(h, {
            onEmit: { Submitted: () => undefined },
            view: ({ root }) =>
              root(h.form).children(
                Input(h, "name"),
                Input(h, "size", {
                  kind: "counted",
                  options: [{ value: "s", label: "Small" }, { value: "m", label: "Medium" }]
                })
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(Locator.attr("name", "size")).toHaveValue("Small,Medium")
      const before = drawn
      yield* play.type(Locator.attr("name", "name"), "Ada")
      assert.strictEqual(drawn, before)
    }))

  it.effect("takes its texts from trans", () =>
    Effect.gen(function*() {
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Form(h, {
            props: { initial: { size: "m" } },
            onEmit: { Submitted: () => undefined },
            view: ({ root }) => root(h.form).children(Input(h, "answer"), Input(h, "size", { kind: "select" }))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(HtmlLocator.role("radio", { name: "Sì" })).toExist()
      yield* play.expect(HtmlLocator.role("radio", { name: "No" })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Svuota Size" })).toExist()
    }))

  it.effect("names the choices of a nullable list too", () =>
    Effect.gen(function*() {
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Form(h, {
            // SAFETY: the test starts from a value the schema refuses.
            props: { initial: { size: "m", answer: true, second: "FR" as "IT" } },
            onEmit: { Submitted: () => undefined },
            view: ({ root, submit }) =>
              root(h.form).children(Input(h, "second"), Errors(h), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/Choose from IT, DE/)
    }))

  it.effect("says on the control what is wrong with an item it offers itself", () =>
    Effect.gen(function*() {
      const Tags = OmegaForm.init().make(
        "TagsForm",
        Schema.Struct({ tags: Schema.Array(Schema.String.check(Schema.isMinLength(2))) })
      )
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Tags.Form(h, {
            props: { initial: { tags: ["ok", "x"] } },
            onEmit: { Submitted: () => undefined },
            view: ({ root, submit }) =>
              root(h.form).children(
                Tags.Input(h, "tags", {
                  kind: "checkboxes",
                  options: [{ value: "ok", label: "Ok" }, { value: "x", label: "X" }]
                }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const field = Locator.attr("data-omega-form", "field")
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      yield* play.expect(field).toHaveText(/at least 2/)
    }))
})
