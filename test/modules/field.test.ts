import { layer } from "@effect/vitest"
import { Effect, Match, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import * as Field from "../../src/Field.ts"
import * as Input from "../../src/Input.ts"
import { make } from "./forms.ts"

const Pet = Schema.Union([
  Schema.TaggedStruct("Cat", { lives: Schema.NonEmptyString }),
  Schema.TaggedStruct("Dog", { breed: Schema.NonEmptyString })
])
const OwnerForm = make("OwnerForm", Schema.Struct({ name: Schema.NonEmptyString, nick: Schema.NonEmptyString, pet: Schema.NullOr(Pet) }))

// Before any form is on a page.
const nameOf = Field.make("name")

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    OwnerForm(h, {
      view: (form) => {
        const fields = [nameOf(form), Field.make(form)("nick", { validateOnBlur: true })]
        return form.root(h.form).children(
          fields.map(({ errorId, errors, id, input, label }) =>
            h.div.key(id).children(
              h.label.attr("for", id).children(label),
              input(h.input),
              h.p.attr("id", errorId).children(errors[0] ?? "")
            )
          ),
          Input.branch(form, "pet"),
          Match.value(Field.tag(form, "pet")).pipe(
            Match.tag("Cat", () => Input.text(form, "pet.lives")),
            Match.tag("Dog", () => Input.text(form, "pet.breed")),
            Match.when(null, () => h.p.attr("role", "note").children("No pet yet")),
            Match.exhaustive
          ),
          form.submit(h.button).children("Save")
        )
      }
    })
})

const textbox = (name: string) => HtmlLocator.role("textbox", { name })

layer(TestHost.layer(), { buildPerTest: true })("Field", (it) => {
  it.effect("gives the parts of a text field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-invalid", "true")
      yield* play.type(textbox("Name"), "Ada")
      yield* play.expect(textbox("Name")).toHaveValue("Ada")
      yield* play.expect(textbox("Nick")).toHaveAttribute("aria-invalid", "true")
    }))

  it.effect("says which branch a union is on", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(HtmlLocator.role("note")).toHaveCount(1)
      yield* play.change(HtmlLocator.role("combobox", { name: "Pet (optional)" }), "Dog")
      yield* play.expect(textbox("Breed")).toHaveCount(1)
      yield* play.expect(textbox("Lives")).toHaveCount(0)
    }))
})
