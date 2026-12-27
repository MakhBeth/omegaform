import { assert, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const amount = OmegaForm.renderer<number>((h, f) =>
  f.wrap(f.control(h.input.attr("data-mark", "amount")).on("input", ({ value }) => f.change(Number(value))))
)

const { bare } = OmegaForm

const Sent = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const page = { name: "Page", model: Schema.Null, message: Sent, events: Sent } as const

const Text = Schema.Struct({ name: Schema.NonEmptyString, note: Schema.NullOr(Schema.String) })

const TextForm = bare.make("TextForm", Text)
const TextPage = Html.component(page).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    TextForm.Form(h, {
      view: ({ root }) =>
        root(h.form).children(TextForm.Input(h, "name"), TextForm.Input(h, "note", { kind: "textarea" }))
    })
})

it.live("bare draws the text inputs", () =>
  Effect.gen(function*() {
    const { html } = yield* HtmlServer.renderToHtml(TextPage, {})
    for (const part of ["<textarea", `type="text"`, "Name", "(optional)"]) assert.include(html, part)
  }))

layer(TestHost.layer(), { buildPerTest: true })("bare", (it) => {
  it.effect("saves with the inputs it is given", () =>
    Effect.gen(function*() {
      const OrderForm = bare.extend({ inputs: { number: amount } })
        .make("OrderForm", Schema.Struct({ name: Schema.NonEmptyString, count: Schema.Number }))
      assert.notProperty(OrderForm, "AutoGen")
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          OrderForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Sent.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                OrderForm.Input(h, "name"),
                OrderForm.Input(h, "count"),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(HtmlLocator.role("textbox", { name: "Name" }), "Ada")
      yield* play.type(HtmlLocator.role("textbox", { name: "Count" }), "3")
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      assert.deepStrictEqual(play.root.emitted, [Sent.Sent({ value: { name: "Ada", count: 3 } })])
    }))
})
