import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { form } from "../../stories/customization/override-form.ts"

const Settings = form.make("SettingsForm", Schema.Struct({ alerts: Schema.Boolean, digest: Schema.Boolean }))

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Settings.Form(h, {
      props: { initial: { alerts: true, digest: false } },
      view: ({ root, submit }) =>
        root(h.form).children(
          Settings.Input(h, "alerts"),
          Settings.Input(h, "digest"),
          submit(h.button).children("Save")
        )
    })
})

it.live("the switch of the docs posts its value without JavaScript", () =>
  Effect.gen(function*() {
    const { html } = yield* HtmlServer.renderToHtml(Page, {})
    // A browser posts the inputs, and not a `<button type="button">`.
    const sent = Array.from(html.matchAll(/<input[^>]*>/g), ([input]): [string, string] => [
      / name="([^"]*)"/.exec(input)?.[1] ?? "",
      / value="([^"]*)"/.exec(input)?.[1] ?? ""
    ])
    const posted = OmegaForm.read(Settings, new URLSearchParams(sent))
    assert.deepStrictEqual(posted.ok && posted.value, { alerts: true, digest: false })
  }))
