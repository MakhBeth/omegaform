import { layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const { make } = OmegaForm.init()
const Text = Schema.String.check(Schema.isMinLength(2))
const Pair = Schema.Struct({ a: Text, b: Text })
const tooShort = "The field requires at least 2 characters"

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const summary = HtmlLocator.role("alert")
const status = HtmlLocator.role("status")
const save = button("Save")

const Message = UiSchema.TaggedEnum({ Sent: {} })
const page = { name: "Page", model: Schema.Null, message: Message } as const

layer(TestHost.layer(), { buildPerTest: true })("Errors", (it) => {
  it.effect("lists a field nobody draws", () =>
    Effect.gen(function*() {
      const PairForm = make("PairForm", Pair)
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PairForm.Form(h, {
            props: { initial: { a: "ok" } },
            onEmit: { Submitted: () => Message.Sent() },
            view: (form) =>
              form.root(h.form).children(
                PairForm.Input(h, "a"),
                PairForm.Errors(h),
                form.submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(summary).toHaveText("")
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(new RegExp(`The form includes errors.*B.*${tooShort}`))
      yield* play.expect(button("B")).toBeAbsent()
    }))

  it.effect("shows a general error and clears it after correction", () =>
    Effect.gen(function*() {
      const mismatch = "Passwörter stimmen nicht überein"
      const Passwords = Schema.Struct({ password: Text, confirmation: Text }).check(
        Schema.makeFilter(({ confirmation, password }) => password === confirmation || mismatch)
      )
      const PasswordsForm = make("PasswordsForm", Passwords)
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PasswordsForm.Form(h, {
            props: { initial: { password: "secret", confirmation: "secre" } },
            onEmit: { Submitted: () => Message.Sent() },
            view: (form) =>
              form.root(h.form).children(
                PasswordsForm.Input(h, "password"),
                PasswordsForm.Input(h, "confirmation"),
                PasswordsForm.Errors(h),
                form.submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(new RegExp(mismatch))
      yield* play.type(textbox("Confirmation"), "secret")
      yield* play.expect(summary).toHaveText("")
    }))

  for (const index of [0, 13]) {
    it.effect(`names one entry per indexed field, at row ${index}`, () =>
      Effect.gen(function*() {
        const RowsForm = make("RowsForm", Schema.Struct({ rows: Schema.Array(Schema.Struct({ text: Text })) }))
        const RowsMessage = UiSchema.TaggedEnum({ Sent: {}, ClickedHide: {} })
        const Page = Html.component({ name: "Page", model: Schema.Boolean, message: RowsMessage }).make({
          init: () => true,
          update: { Sent: ($) => $.model, ClickedHide: () => false },
          view: (h, drawn) =>
            RowsForm.Form(h, {
              props: {
                initial: { rows: Array.from({ length: index + 1 }, (_, row) => ({ text: row === index ? "" : "ok" })) }
              },
              onEmit: { Submitted: () => RowsMessage.Sent() },
              view: (form) =>
                form.root(h.form).children(
                  drawn ? RowsForm.Input(h, `rows.${index}.text`, { label: "Row text" }) : null,
                  RowsForm.Errors(h),
                  h.button.attr("type", "button").on("click", RowsMessage.ClickedHide()).children("Hide"),
                  form.submit(h.button).children("Save")
                )
            })
        })
        const entries = Locator.inside(summary, Locator.tag("li"))
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(entries).toHaveCount(1)
        yield* play.expect(entries).toHaveText(new RegExp(`^Row text.*${tooShort}$`))
        yield* play.expect(button("Row text")).toExist()
        // The summary names the field without adding to the name of its control.
        yield* play.expect(textbox("Row text")).toExist()

        yield* play.click(button("Hide"))
        yield* play.expect(entries).toHaveCount(1)
        yield* play.expect(entries).toHaveText(new RegExp(`^Text.*${tooShort}$`))
        yield* play.expect(button("Text")).toBeAbsent()
      }))
  }

  it.effect("translates its title and labels", () =>
    Effect.gen(function*() {
      const texts = new Map([["form.includes_error", "Il modulo contiene errori"], ["user.fields.b", "Cognome"]])
      const PairForm = OmegaForm.init({ trans: (key) => texts.get(key) }).make("PairForm", Pair, { i18nNamespace: "user" })
      const Page = Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PairForm.Form(h, {
            props: { initial: { a: "ok" } },
            onEmit: { Submitted: () => Message.Sent() },
            view: (form) =>
              form.root(h.form).children(PairForm.Errors(h), form.submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Cognome/)
    }))
})

let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()
const refuse = (errors: OmegaForm.Rejected["errors"]) =>
  Effect.suspend(() => {
    const pending = answer
    answer = Deferred.makeUnsafe()
    return Deferred.fail(pending, new OmegaForm.Rejected({ errors }))
  })

const Distinct = Pair.check(Schema.makeFilter(({ a, b }) => a !== b || { path: ["a"], issue: "A and B must differ" }))

class SavePair extends Command.Service<SavePair>()("SavePair", {
  args: { pair: Schema.toType(Pair) },
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(() => Effect.suspend(() => Deferred.await(answer)))
}

const savedPage = (trans?: (key: string) => string | undefined) => {
  const SavedForm = OmegaForm.init(trans === undefined ? {} : { trans }).make("SavedForm", Distinct, {
    save: (pair) => SavePair.make({ pair })
  })
  return Html.component(page).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      SavedForm.Form(h, {
        props: { initial: { a: "ok", b: "no" } },
        onEmit: { Submitted: () => Message.Sent() },
        view: (form) =>
          form.root(h.form).children(
            SavedForm.Input(h, "a"),
            SavedForm.Input(h, "b"),
            SavedForm.Errors(h),
            SavedForm.Status(h),
            form.submit(h.button).children("Save")
          )
      })
  })
}

layer(Layer.mergeAll(TestHost.layer(), SavePair.layer), { buildPerTest: true })("a form that saves", (it) => {
  it.effect("merges the schema's and the server's error on one field", () =>
    Effect.gen(function*() {
      const entries = Locator.inside(summary, Locator.tag("li"))
      const play = yield* HtmlPlay.make(savedPage(), {})
      yield* play.click(save)
      yield* refuse([{ path: "", message: "Try later" }, { path: "a", message: "taken" }, { path: "a", message: "banned" }])
      yield* play.expect(entries).toHaveCount(1)
      yield* play.expect(entries).toHaveText(/^A.*taken$/)
      yield* play.expect(summary).toHaveText(/Try later/)

      yield* play.type(textbox("B"), "ok")
      yield* play.click(save)
      yield* play.expect(entries).toHaveCount(1)
      yield* play.expect(entries).toHaveText(/^A.*A and B must differ$/)
    }))

  it.effect("says that it is saving", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(savedPage(), {})
      yield* play.expect(status).toHaveText("")
      yield* play.click(save)
      yield* play.expect(status).toHaveText("Saving…")
      yield* refuse([])
      yield* play.expect(status).toHaveText("")
    }))

  it.effect("says it in the app's language", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(savedPage((key) => key === "form.saving" ? "Salvataggio…" : undefined), {})
      yield* play.click(save)
      yield* play.expect(status).toHaveText("Salvataggio…")
    }))
})
