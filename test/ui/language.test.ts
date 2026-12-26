import { assert, it, layer } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Fields = Schema.Struct({ name: Schema.NonEmptyString, note: Schema.NullOr(Schema.String) })

const italian: OmegaForm.Messages = {
  "form.includes_error": "Il modulo contiene errori",
  "form.optional": "opzionale",
  "general.fields.name": "Nome",
  "signup.errors.taken": ({ name }) => `${name} ha già un account`
}

class Refuse extends Command.Service<Refuse>()("Refuse", { success: Schema.Void, error: OmegaForm.Rejected }) {
  static readonly layer = this.toLayer(() =>
    Effect.fail(
      new OmegaForm.Rejected({
        errors: [
          { path: "name", message: "Ada has an account", key: "signup.errors.taken", params: { name: "Ada" } },
          { path: "", message: "Not created", key: "signup.errors.unknown" }
        ]
      })
    )
  )
}

const Message = UiSchema.TaggedEnum({ Switched: {} })
const page = { name: "Page", model: Schema.Literals(["en", "it"]), message: Message } as const
const still = { init: () => "en" as const, update: () => "it" as const }

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const summary = Locator.attr("data-omega-form", "summary")

const SignupForm = OmegaForm.make("SignupForm", Fields, { save: () => Refuse.make() })
const Signup = Html.component({ name: "Signup", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    SignupForm.Form(h, {
      view: ({ root, submit }) =>
        root(h.form).children(
          SignupForm.Input(h, "name"),
          SignupForm.Input(h, "note"),
          SignupForm.Errors(h),
          submit(h.button).children("Save")
        )
    })
})

layer(Layer.merge(TestHost.layer(), Refuse.layer), { buildPerTest: true })("Language", (it) => {
  it.effect("switches a form below it, refused errors included, and keeps the draft", () =>
    Effect.gen(function*() {
      const Page = Html.component(page).make({
        ...still,
        view: (h, locale) =>
          OmegaForm.Language(h, {
            props: { trans: locale === "it" ? italian : undefined },
            view: () => h.div(h.button.on("click", Message.Switched()).children("IT"), Signup(h, {}))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("Name"), "Ada")
      yield* play.click(button("Save"))
      yield* play.expect(summary).toHaveText(/The form includes errors.*Not created.*Name.*Ada has an account/)
      yield* play.click(button("IT"))
      yield* play.expect(textbox("Nome")).toHaveValue("Ada")
      yield* play.expect(textbox("Note (opzionale)")).toExist()
      // `Not created` has a key without a translation, so its message stays.
      yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Not created.*Nome.*Ada ha già un account/)
    }))

  it.effect("goes over init and under the props of the form, one message at a time", () =>
    Effect.gen(function*() {
      const Made = OmegaForm.init({
        trans: { "general.fields.name": "init", "general.fields.note": "init", "form.optional": "init" }
      }).make("MadeForm", Fields)
      const Page = Html.component(page).make({
        ...still,
        view: (h) =>
          OmegaForm.Language(h, {
            props: { trans: { "general.fields.name": "page", "form.optional": "page" } },
            view: () =>
              Made.Form(h, {
                props: { trans: { "general.fields.name": "props" } },
                view: ({ root }) => root(h.form).children(Made.Input(h, "name"), Made.Input(h, "note"))
              })
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("props")).toExist()
      yield* play.expect(textbox("init (page)")).toExist()
    }))
})

it.live("must be above a form whose base has trans: \"page\"", () =>
  Effect.gen(function*() {
    const Made = OmegaForm.extend({ trans: "page" }).make("MadeForm", Fields)
    const Page = Html.component(page).make({
      ...still,
      view: (h) => Made.Form(h, { view: ({ root }) => root(h.form).children(Made.Input(h, "name")) })
    })
    // @ts-expect-error it lacks `Language`: see language.types.ts
    const drawn: Effect.Effect<{ readonly html: string }> = HtmlServer.renderToHtml(Page, {})
    assert.notInclude((yield* drawn).html, "<form")
  }))
