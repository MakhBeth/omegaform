import { layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Feedback from "../../src/Feedback.ts"
import * as Input from "../../src/Input.ts"
import * as Rows from "../../src/Rows.ts"
import { make } from "./forms.ts"

const TeamForm = make("TeamForm", Schema.Struct({
  name: Schema.NonEmptyString,
  people: Schema.Array(Schema.Struct({ email: Schema.NonEmptyString }))
}))

const pageWith = (view?: Feedback.SummaryView) =>
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      TeamForm(h, {
        props: { initial: { people: [{ email: "" }, { email: "" }] } },
        view: (form) =>
          form.root(h.form).children(
            Feedback.errors(form, { view }),
            Input.text(form, "name"),
            Rows.make(form, "people").rows.map((person) =>
              person.root(h.fieldset).children(
                person.title(h.legend).children(`Person ${person.index + 1}`),
                Input.text(form, `${person.path}.email`),
                person.remove(h.button).children("Remove")
              )
            ),
            Feedback.status(form),
            form.submit(h.button).children("Save")
          )
      })
  })

const alert = HtmlLocator.role("alert")
const status = HtmlLocator.role("status")
const save = HtmlLocator.role("button", { name: "Save" })

layer(TestHost.layer(), { buildPerTest: true })("Feedback", (it) => {
  it.effect("says what is wrong after a refused submit, by the label of each field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith(), {})
      yield* play.expect(alert).toHaveText("")
      yield* play.click(save)
      yield* play.expect(alert).toHaveText(
        "The form includes errorsName Enter a valueEmail (row 1) Enter a valueEmail (row 2) Enter a value"
      )
      yield* play.expect(Locator.inside(alert, HtmlLocator.role("link", { name: "Name" }))).toHaveCount(1)
      yield* play.expect(Locator.inside(alert, HtmlLocator.role("link", { name: "Email (row 2)" }))).toHaveCount(1)
      yield* play.type(HtmlLocator.role("textbox", { name: "Name" }), "Ada")
      yield* play.expect(Locator.inside(alert, HtmlLocator.role("link", { name: "Name" }))).toHaveCount(0)
    }))

  it.effect("draws a summary of your own", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageWith((h, { entries }) => h.p.children(`To fix: ${entries.map(({ label }) => label).join(", ")}`)),
        {}
      )
      yield* play.click(save)
      yield* play.expect(alert).toHaveText("To fix: Name, Email (row 1), Email (row 2)")
    }))

  it.effect("says when a row is gone", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith(), {})
      yield* play.expect(status).toHaveText("")
      yield* play.click(HtmlLocator.role("button", { name: "Remove Person 1" }))
      yield* play.expect(status).toHaveText("Row 1 removed, 1 left")
    }))
})
