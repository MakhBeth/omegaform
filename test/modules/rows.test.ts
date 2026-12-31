import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Input from "../../src/Input.ts"
import * as Rows from "../../src/Rows.ts"
import { make } from "./forms.ts"

const Address = Schema.Struct({ city: Schema.NonEmptyString })
const Team = Schema.Struct({
  people: Schema.Array(Schema.Struct({ name: Schema.String, home: Schema.NullOr(Address) })),
  address: Schema.optionalKey(Address)
})
const TeamForm = make("TeamForm", Team)

// Before any form is on a page.
const people = Rows.make("people")
const address = Rows.optional("address")

const button = (name: string) => HtmlLocator.role("button", { name })
const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const group = (name: string) => HtmlLocator.role("group", { name })

const pageOf = (sent: Array<unknown>) =>
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($, value) => {
      sent.push(value)
      return $.model
    },
    view: (h) =>
      TeamForm(h, {
        onEmit: { Submitted: ({ value }) => value },
        view: (form) => {
          const [all, only] = [people(form), address(form)]
          const sectionAt = Rows.optional(form)
          return form.root(h.form).children(
            all.rows.map((person) => {
              const home = sectionAt(`${person.path}.home`)
              return person.root(h.fieldset).children(
                person.title(h.legend).children(`Person ${person.index + 1}`),
                Input.text(form, `${person.path}.name`),
                home.exists
                  ? home.root(h.fieldset).children(
                      home.title(h.legend).children("Home"),
                      Input.text(form, `${person.path}.home.city`, { label: "Home city" }),
                      home.remove(h.button).children("Remove")
                    )
                  : home.add(h.button).children("Add a home"),
                person.remove(h.button).children("Remove")
              )
            }),
            all.add(h.button).children("Add a person"),
            only.exists
              ? only.root(h.fieldset).children(
                  only.title(h.legend).children("Address"),
                  Input.text(form, "address.city"),
                  only.remove(h.button).children("Remove")
                )
              : only.add(h.button).children("Add an address"),
            form.submit(h.button).children("Save")
          )
        }
      })
  })

layer(TestHost.layer(), { buildPerTest: true })("Rows", (it) => {
  it.effect("adds and takes away a struct that can be missing", () =>
    Effect.gen(function*() {
      const sent: Array<unknown> = []
      const play = yield* HtmlPlay.make(pageOf(sent), {})
      yield* play.expect(textbox("City")).toHaveCount(0)
      yield* play.click(button("Save"))
      yield* play.click(button("Add an address"))
      yield* play.expect(button("Add an address")).toHaveCount(0)
      yield* play.click(button("Save"))
      yield* play.expect(textbox("City")).toHaveAttribute("aria-invalid", "true")
      yield* play.type(textbox("City"), "Roma")
      yield* play.click(button("Save"))
      yield* play.click(button("Remove Address"))
      yield* play.click(button("Save"))
      yield* play.click(button("Add an address"))
      yield* play.expect(textbox("City")).toHaveValue("")
      assert.deepStrictEqual(sent, [{ people: [] }, { people: [], address: { city: "Roma" } }, { people: [] }])
    }))

  it.effect("keeps such a struct with its row when another row goes", () =>
    Effect.gen(function*() {
      const sent: Array<unknown> = []
      const play = yield* HtmlPlay.make(pageOf(sent), {})
      yield* play.click(button("Add a person"))
      yield* play.click(button("Add a person"))
      yield* play.type(Locator.inside(group("Person 2"), textbox("Name (optional)")), "Ada")
      yield* play.click(Locator.inside(group("Person 2"), button("Add a home")))
      yield* play.type(textbox("Home city"), "Roma")
      yield* play.click(button("Remove Person 1"))
      yield* play.expect(group("Person 1")).toHaveCount(1)
      yield* play.expect(group("Person 2")).toHaveCount(0)
      yield* play.expect(textbox("Home city")).toHaveValue("Roma")
      yield* play.click(button("Save"))
      assert.deepStrictEqual(sent, [{ people: [{ name: "Ada", home: { city: "Roma" } }] }])
    }))
})
