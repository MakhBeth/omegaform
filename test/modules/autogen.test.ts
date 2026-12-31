import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as AutoGen from "../../src/AutoGen.ts"
import * as Feedback from "../../src/Feedback.ts"
import * as Input from "../../src/Input.ts"
import { make } from "./forms.ts"

const Team = Schema.Struct({
  title: Schema.NonEmptyString,
  size: Schema.Finite,
  tier: Schema.Literals(["Standard", "Priority"]),
  phones: Schema.Array(Schema.NonEmptyString),
  people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, notes: Schema.String }))
})
const TeamForm = make("TeamForm", Team)
type TeamView = Parameters<NonNullable<Parameters<typeof TeamForm>[1]["view"]>>[0]

const own = AutoGen.withInputs({
  text: Input.withDefaults(Input.text, { attrs: { class: "wide" } }),
  radio: Input.select
})

// Before any form is on a page.
const title = AutoGen.input("title", { label: "Name of the team" })
const ownTitle = own.input("title", { label: "Name of the team" })

const pageOf = (fields: (form: TeamView) => Input.Drawn<"TeamForm">, sent: Array<unknown> = []) =>
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($, value) => {
      sent.push(value)
      return $.model
    },
    view: (h) =>
      TeamForm(h, {
        props: { initial: { size: 3, tier: "Standard", phones: [""], people: [{ name: "" }, { name: "" }] } },
        onEmit: { Submitted: ({ value }) => value },
        view: (form) =>
          form.root(h.form).children(
            fields(form),
            Feedback.errors(form),
            form.submit(h.button).children("Save"),
            Feedback.status(form)
          )
      })
  })

const alert = HtmlLocator.role("alert")
const save = HtmlLocator.role("button", { name: "Save" })
const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const inside = (name: string) => Locator.inside(HtmlLocator.role("group", { name }), textbox("Name"))

layer(TestHost.layer(), { buildPerTest: true })("AutoGen", (it) => {
  for (const [name, { fields }] of Object.entries({ fields: AutoGen, "fields with other inputs": own })) {
    it.effect(`${name} draws all of a form, and submits it`, () =>
      Effect.gen(function*() {
        const sent: Array<unknown> = []
        const play = yield* HtmlPlay.make(pageOf((form) => fields(form), sent), {})
        yield* play.type(textbox("Title"), "Ours")
        yield* play.type(textbox("Phones 1"), "123")
        yield* play.type(inside("People 1"), "Ada")
        yield* play.type(inside("People 2"), "Bo")
        yield* play.click(save)
        assert.deepStrictEqual(sent, [{
          title: "Ours",
          size: 3,
          tier: "Standard",
          phones: ["123"],
          people: [{ name: "Ada", notes: "" }, { name: "Bo", notes: "" }]
        }])
      }))

    it.effect(`${name} says in the summary which row has an error`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf((form) => fields(form, { labelMap: { "people.name": "Full name" } })), {})
        yield* play.click(save)
        for (const label of ["Title", "Phones 1", "Full name (row 1)", "Full name (row 2)"]) {
          yield* play.expect(Locator.inside(alert, HtmlLocator.role("link", { name: label }))).toHaveCount(1)
        }
      }))
  }

  it.effect("fields takes only some, and draws one by hand", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf((form) =>
          AutoGen.fields(form, {
            pick: ["title", "people"],
            omit: ["people.name"],
            draw: { "people.notes": (path) => Input.textarea(form, path, { label: "Remarks" }) }
          })
        ),
        {}
      )
      yield* play.expect(textbox("Title")).toHaveCount(1)
      yield* play.expect(textbox("Phones 1")).toHaveCount(0)
      yield* play.expect(textbox("Name")).toHaveCount(0)
      yield* play.expect(textbox("Remarks (optional)")).toHaveCount(2)
    }))

  it.effect("withInputs puts an input in the place of the one the schema picks", () =>
    Effect.gen(function*() {
      const radio = HtmlLocator.role("radio", { name: "Priority" })
      const select = HtmlLocator.role("combobox", { name: "Tier" })
      const before = yield* HtmlPlay.make(pageOf((form) => AutoGen.fields(form)), {})
      yield* before.expect(radio).toHaveCount(1)
      const after = yield* HtmlPlay.make(pageOf((form) => own.fields(form)), {})
      yield* after.expect(radio).toHaveCount(0)
      yield* after.expect(select).toHaveCount(1)
      yield* after.expect(textbox("Title")).toHaveAttribute("class", "wide")
      yield* after.expect(HtmlLocator.role("textbox", { name: "Size" })).toHaveValue("3")
    }))

  for (const [name, field] of Object.entries({ input: title, "input of withInputs": ownTitle })) {
    it.effect(`${name} draws one field as the schema says`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(field), {})
        yield* play.click(save)
        yield* play.expect(textbox("Name of the team")).toHaveAttribute("aria-invalid", "true")
        yield* play.type(textbox("Name of the team"), "Ours")
        yield* play.expect(textbox("Name of the team")).toHaveValue("Ours")
      }))
  }
})
