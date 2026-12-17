import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { makeForm } from "./generatedForm.ts"

const Left = makeForm("LeftForm", Schema.Struct({ name: Schema.String, birthday: Schema.DateFromString }))
const Right = makeForm("RightForm", Schema.Struct({ city: Schema.String }))

const PageEvents = UiSchema.TaggedEnum({
  SavedLeft: { name: Schema.String, year: Schema.Number },
  SavedRight: { city: Schema.String }
})

const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: PageEvents,
  events: PageEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    h.main(
      Left.Form(h, {
        onEmit: {
          Submitted: ({ value }) => PageEvents.SavedLeft({ name: value.name, year: value.birthday.getUTCFullYear() })
        },
        view: (form) =>
          form.root(h.form.attr("aria-label", "left")).children(
            Left.Input(h, { key: "name", props: { path: "name" } }),
            Left.Input(h, { key: "birthday", props: { path: "birthday" } }),
            h.output(form.fields.map((field) => field.path).join(",")),
            h.button.attr("type", "submit").children("Save left")
          )
      }),
      Right.Form(h, {
        onEmit: { Submitted: ({ value }) => PageEvents.SavedRight(value) },
        view: (form) =>
          form.root(h.form.attr("aria-label", "right")).children(
            Right.Input(h, { key: "city", props: { path: "city" } }),
            h.button.attr("type", "submit").children("Save right")
          )
      })
    )
})

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })

layer(TestHost.layer(), { buildPerTest: true })("generated form", (it) => {
  it.effect("decodes the draft its inputs write and emits it on submit", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("name"), "Ada")
      yield* play.type(textbox("birthday"), "1815-12-10")
      yield* play.click(button("Save left"))
      assert.deepStrictEqual(play.root.emitted, [PageEvents.SavedLeft({ name: "Ada", year: 1815 })])
    }))

  it.effect("emits nothing while the draft does not decode", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("name"), "Ada")
      yield* play.click(button("Save left"))
      assert.deepStrictEqual(play.root.emitted, [])
      yield* play.expect(textbox("name")).toHaveValue("Ada")
    }))

  it.effect("keeps two forms on one page apart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("city"), "Roma")
      yield* play.expect(textbox("name")).toHaveValue("")
      yield* play.click(button("Save right"))
      assert.deepStrictEqual(play.root.emitted, [PageEvents.SavedRight({ city: "Roma" })])
    }))

  it.effect("reports mounted inputs to the form", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(HtmlLocator.role("status")).toHaveText("name,birthday")
    }))
})
