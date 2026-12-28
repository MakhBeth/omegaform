import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Letters = Schema.Literals(["x", "y"])
const Picks = Schema.Struct({ one: Letters, chips: Schema.Array(Letters), many: Schema.Array(Letters) })
const PicksForm = OmegaForm.make("PicksForm", Picks)

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    PicksForm.Form(h, {
      props: { initial: { one: "x", chips: ["y"], many: ["x"] } },
      view: ({ root }) =>
        root(h.form).children(
          PicksForm.Input(h, "one", { kind: "autocomplete" }),
          PicksForm.Input(h, "chips", { kind: "autocompletemultiple" }),
          PicksForm.Input(h, "many", { kind: "multiple" })
        )
    })
})

it.live("the server sends the full controls, not what stands in for them", () =>
  Effect.gen(function*() {
    const { html } = yield* HtmlServer.renderToHtml(Page, {})
    assert.notInclude(html, "<select")
    assert.strictEqual(html.match(/role="combobox"/g)?.length, 3)
  }))
