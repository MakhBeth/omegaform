import { assert, it, layer } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Fields = Schema.Struct({ name: Schema.NonEmptyString, note: Schema.NullOr(Schema.String) })

const LanguageSchema = Schema.Literals(["en", "it"])
type Language = typeof LanguageSchema.Type

const texts: Readonly<Record<Language, OmegaForm.Messages>> = {
  en: { "form.optional": "if needed" },
  it: {
    "form.includes_error": "Il modulo contiene errori",
    "form.optional": "opzionale",
    "general.fields.name": "Nome",
    "signup.errors.taken": ({ name }) => `${name} ha già un account`
  }
}

const Switched = UiSchema.TaggedEnum({ Switched: {} })

/** The provider of an app, which knows nothing of forms. */
const Settings = Html.component({
  name: "Settings",
  props: Schema.Struct({ start: LanguageSchema }),
  model: LanguageSchema,
  message: Switched,
  shares: {
    value: ({ model }) => ({ language: model }),
    schema: Schema.Struct({ language: LanguageSchema }),
    receives: ["Switched"]
  }
}).make({ init: ($) => $.props.start, update: () => "it" })

const app = OmegaForm.init({ trans: { from: Settings, texts: ({ language }) => texts[language] } })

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

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const summary = Locator.attr("data-omega-form", "summary")

const SignupForm = app.make("SignupForm", Fields, { save: () => Refuse.make() })
const Signup = Html.component({ name: "Signup", model: Schema.Null, message: Switched }).make({
  init: () => null,
  update: ($) => $.send(Settings, Switched.Switched()),
  view: (h) =>
    h.div(
      h.button.on("click", Switched.Switched()).children("IT"),
      SignupForm.Form(h, {
        view: ({ root, submit }) =>
          root(h.form).children(
            SignupForm.Input(h, "name"),
            SignupForm.Input(h, "note"),
            SignupForm.Errors(h),
            submit(h.button).children("Save")
          )
      })
    )
})

const signupIn = (start: Language) => Component.provide(Signup, [{ provider: Settings, props: () => ({ start }) }])

const PropsForm = app.extend({ classes: { label: "later" } })
  .make("PropsForm", Fields)
const Props = Html.component({ name: "Props", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    PropsForm.Form(h, {
      props: { trans: { "general.fields.name": "props" } },
      view: ({ root }) => root(h.form).children(PropsForm.Input(h, "name"), PropsForm.Input(h, "note"))
    })
})

const NoteForm = app.make("NoteForm", Fields)
const Dialog = Html.component({
  name: "Dialog",
  model: Schema.Literals(["open", "closing"]),
  message: UiSchema.TaggedEnum({ Switched: {}, AskedToClose: {} })
}).make({
  init: () => "open",
  update: {
    Switched: ($) => $.send(Settings, Switched.Switched()),
    AskedToClose: () => "closing"
  },
  view: (h, dialog) =>
    h.div(
      h.button.on("click", { _tag: "Switched" }).children("IT"),
      h.button.on("click", { _tag: "AskedToClose" }).children("Close"),
      OmegaForm.Leaving(h, {
        props: { closing: dialog === "closing" },
        view: ({ asking, discard }) =>
          h.div(
            NoteForm.Form(h, {
              props: { initial: { name: "Ada" } },
              view: ({ root }) => root(h.form).children(NoteForm.Input(h, "name"))
            }),
            asking ? discard(h.button).children("Discard") : null
          )
      })
    )
})

layer(Layer.merge(TestHost.layer(), Refuse.layer), { buildPerTest: true })("the language of the app", (it) => {
  it.effect("changes labels and visible errors, refused ones included, and keeps the draft", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(signupIn("en"), {})
      yield* play.expect(textbox("Note (if needed)")).toExist()
      yield* play.click(button("Save"))
      yield* play.expect(summary).toHaveText(/The form includes errors.*Name/)
      yield* play.type(textbox("Name"), "Ada")
      yield* play.click(button("Save"))
      yield* play.expect(summary).toHaveText(/The form includes errors.*Not created.*Name.*Ada has an account/)
      yield* play.click(button("IT"))
      yield* play.expect(textbox("Nome")).toHaveValue("Ada")
      yield* play.expect(textbox("Note (opzionale)")).toExist()
      // `Not created` has a key without a translation, so its message stays.
      yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Not created.*Nome.*Ada ha già un account/)
    }))

  it.effect("goes with a `Leaving`: a new language discards nothing, and a discard keeps the language", () =>
    Effect.gen(function*() {
      const Page = Component.provide(Dialog, [{ provider: Settings, props: () => ({ start: "en" as const }) }])
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("Name"), "Grace")
      yield* play.click(button("IT"))
      yield* play.expect(textbox("Nome")).toHaveValue("Grace")
      yield* play.click(button("Close"))
      yield* play.click(button("Discard"))
      yield* play.expect(textbox("Nome")).toHaveValue("Ada")
    }))

  it.effect("goes under the props of the form, one message at a time, also in a later base", () =>
    Effect.gen(function*() {
      const Page = Component.provide(Props, [{ provider: Settings, props: () => ({ start: "it" as const }) }])
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("props")).toExist()
      yield* play.expect(textbox("Note (opzionale)")).toExist()
    }))
})

const FixedForm = OmegaForm.init({ trans: { "general.fields.name": "under", "general.fields.note": "Under" } })
  .extend({ trans: { from: Settings, texts: ({ language }) => texts[language] } })
  .extend({ trans: { "form.optional": "over" } })
  .make("FixedForm", Fields)
const Fixed = Html.component({
  name: "Fixed",
  props: Schema.Struct({ rejected: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { state } = OmegaForm.read(FixedForm, new URLSearchParams("name=Ada&note="))
    return FixedForm.Form(h, {
      props: h.props.rejected
        ? {
            from: {
              ...state,
              rejected: [{ path: "name", message: "Taken", key: "signup.errors.taken", params: { name: "Ada" } }]
            }
          }
        : {},
      view: ({ root }) =>
        root(h.form).children(FixedForm.Input(h, "name"), FixedForm.Input(h, "note"), FixedForm.Errors(h))
    })
  }
})
const fixedIn = Component.provide(Fixed, [{ provider: Settings, props: () => ({ start: "it" as const }) }])

it.live("goes over the fixed messages of the base, and under those of a later one", () =>
  Effect.gen(function*() {
    const { html } = yield* HtmlServer.renderToHtml(fixedIn, { rejected: false })
    assert.include(html, "Nome")
    assert.notInclude(html, "under")
    assert.include(html, "Under")
    assert.include(html, "over")
    assert.notInclude(html, "opzionale")
  }))

it.live("takes a dictionary with a key called `from`", () =>
  Effect.gen(function*() {
    const trans = { from: "Da", "form.optional": "facoltativo" }
    const Catalog = OmegaForm.init({ trans }).make("Catalog", Fields)
    const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => Catalog.Form(h, { view: ({ root }) => root(h.form).children(Catalog.Input(h, "note")) })
    })
    const { html } = yield* HtmlServer.renderToHtml(Page, {})
    assert.include(html, "facoltativo")
  }))

it("refuses a key of ours for an error of the server", () => {
  const isRejected = Schema.is(OmegaForm.Rejected.fields.errors)
  assert.isTrue(isRejected([{ path: "name", message: "Taken", key: "signup.errors.taken" }]))
  assert.isFalse(isRejected([{ path: "name", message: "Taken", key: "validation.empty" }]))
})

it.live("translates the errors added to a post", () =>
  Effect.gen(function*() {
    const { html } = yield* HtmlServer.renderToHtml(fixedIn, { rejected: true })
    assert.include(html, "Ada ha già un account")
    assert.notInclude(html, "Taken")
  }))

it.live("doesn't mix two pages drawn on the server at the same time", () =>
  Effect.gen(function*() {
    const languages = Array.from({ length: 20 }, (_, n): Language => n % 2 === 0 ? "en" : "it")
    const pages = yield* Effect.forEach(
      languages,
      (language) =>
        Effect.yieldNow.pipe(
          Effect.andThen(HtmlServer.renderToHtml(signupIn(language), {})),
          Effect.map(({ html }) => html)
        ),
      { concurrency: "unbounded" }
    )
    for (const [n, html] of pages.entries()) {
      assert.strictEqual(html.includes("opzionale"), languages[n] === "it")
      assert.strictEqual(html.includes("if needed"), languages[n] === "en")
    }
  }).pipe(Effect.provide(Refuse.layer)))
