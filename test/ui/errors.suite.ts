import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const form = OmegaForm.init()
  const Text = Schema.String.check(Schema.isMinLength(2))
  const Pair = Schema.Struct({ a: Text, b: Text })
  const tooShort = "Enter at least 2 characters"

  const textbox = (name: string) => HtmlLocator.role("textbox", { name })
  const button = (name: string) => HtmlLocator.role("button", { name })
  const link = (name: string) => HtmlLocator.role("link", { name })
  const summary = HtmlLocator.role("alert")
  const status = HtmlLocator.role("status")
  const save = button("Save")

  const Message = UiSchema.TaggedEnum({ Sent: {} })
  const page = { name: "Page", model: Schema.Null, message: Message } as const

  layer(TestHost.layer(), { buildPerTest: true })("Errors", (it) => {
    it.effect("lists a field nobody draws", () =>
      Effect.gen(function*() {
        const PairForm = form.make("PairForm", Pair)
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            PairForm.Form(h, {
              props: { initial: { a: "ok" } },
              onEmit: { Submitted: () => Message.Sent() },
              view: ({ root, submit }) =>
                root(h.form).children(
                  PairForm.Input(h, "a"),
                  PairForm.Errors(h),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(summary).toHaveText("")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(new RegExp(`The form includes errors.*B.*${tooShort}`))
        yield* play.expect(link("B")).toBeAbsent()
      }))

    it.effect("shows a general error and clears it after correction", () =>
      Effect.gen(function*() {
        const mismatch = "Passwords do not match"
        const Passwords = Schema.Struct({ password: Text, confirmation: Text }).check(
          Schema.makeFilter(({ confirmation, password }) => password === confirmation || mismatch)
        )
        const PasswordsForm = form.make("PasswordsForm", Passwords)
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            PasswordsForm.Form(h, {
              props: { initial: { password: "secret", confirmation: "secre" } },
              onEmit: { Submitted: () => Message.Sent() },
              view: ({ root, submit }) =>
                root(h.form).children(
                  PasswordsForm.Input(h, "password"),
                  PasswordsForm.Input(h, "confirmation"),
                  PasswordsForm.Errors(h),
                  submit(h.button).children("Save")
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
          const RowsForm = form.make("RowsForm", Schema.Struct({ rows: Schema.Array(Schema.Struct({ text: Text })) }))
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
                view: ({ root, submit }) =>
                  root(h.form).children(
                    drawn ? RowsForm.Input(h, `rows.${index}.text`, { label: "Row text" }) : null,
                    RowsForm.Errors(h),
                    h.button.attr("type", "button").on("click", RowsMessage.ClickedHide()).children("Hide"),
                    submit(h.button).children("Save")
                  )
              })
          })
          const entries = Locator.inside(summary, Locator.tag("li"))
          const play = yield* HtmlPlay.make(Page, {})
          yield* play.click(save)
          yield* play.expect(entries).toHaveCount(1)
          yield* play.expect(entries).toHaveText(new RegExp(`^Row text.*${tooShort}$`))
          yield* play.expect(link("Row text")).toHaveAttribute("href", /^#/)
          yield* play.expect(textbox("Row text")).toExist()

          yield* play.click(button("Hide"))
          yield* play.expect(entries).toHaveCount(1)
          yield* play.expect(entries).toHaveText(`Text (row ${index + 1}) ${tooShort}`)
          yield* play.expect(link(`Text (row ${index + 1})`)).toBeAbsent()
        }))
    }

    const People = Schema.Struct({
      people: Schema.Array(Schema.Struct({
        name: Text,
        phones: Schema.Array(Schema.Struct({ number: Text }))
      }))
    })
    const peoplePage = (trans: OmegaForm.Messages = {}) => {
      const PeopleForm = OmegaForm.init({ trans }).make("PeopleForm", People)
      return Html.component(page).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PeopleForm.Form(h, {
            props: {
              initial: {
                people: [{ name: "", phones: [] }, { name: "", phones: [{ number: "" }] }, { name: "", phones: [] }]
              }
            },
            onEmit: { Submitted: () => Message.Sent() },
            view: ({ array, root, submit }) =>
              root(h.form).children(
                array("people").rows.map((row) =>
                  row.root(h.div).children(
                    PeopleForm.Input(h, `${row.path}.name`),
                    array(`${row.path}.phones`).rows.map((phone) => PeopleForm.Input(h, `${phone.path}.number`))
                  )
                ),
                PeopleForm.Errors(h),
                submit(h.button).children("Save")
              )
          })
      })
    }

    it.effect("says which row an entry is about, and leaves the label of the field alone", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(peoplePage(), {})
        yield* play.click(save)
        for (const name of ["Name (row 1)", "Name (row 2)", "Number (row 2.1)", "Name (row 3)"]) {
          yield* play.expect(link(name)).toHaveCount(1)
        }
        yield* play.expect(textbox("Name")).toHaveCount(3)
      }))

    it.effect("takes no field with a number for a name, nor a fixed position, for a row", () =>
      Effect.gen(function*() {
        const Sales = form.make(
          "SalesForm",
          Schema.Struct({
            sales: Schema.Struct({ 2024: Schema.NonEmptyString }),
            range: Schema.Tuple([Schema.Struct({ from: Schema.NonEmptyString })]),
            pair: Schema.Tuple([Schema.String, Schema.String])
          })
        )
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Sales.Form(h, {
              props: { initial: { range: [{ from: "" }] } },
              onEmit: { Submitted: () => Message.Sent() },
              view: ({ root, submit }) =>
                root(h.form).children(
                  Sales.Input(h, "sales.2024"),
                  Sales.Input(h, "range.0.from"),
                  Sales.Errors(h),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(link("From")).toHaveCount(1)
        yield* play.expect(link("Sales")).toHaveCount(1)
        yield* play.expect(summary).toHaveText(/Pair/)
        yield* play.expect(link("Pair")).toBeAbsent()
      }))

    it.effect("translates which row", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          peoplePage({ "form.row_label": ({ label, row }) => `${label}, riga ${row}` }),
          {}
        )
        yield* play.click(save)
        yield* play.expect(link("Number, riga 2.1")).toExist()
      }))

    it.effect("draws the summary from init", () =>
      Effect.gen(function*() {
        const PairForm = OmegaForm.init({
          errors: (h, { entries, focus, title }) => h.div(
            h.h2(title),
            h.ul(entries.map(({ id, label, message, path }) => {
              const text = `${message}: ${label}`
              return h.li.key(path).children(
                id === undefined
                  ? text
                  : h.a.attr("href", `#${id}`).on("click", focus(id), { preventDefault: true }).children(text)
              )
            }))
          )
        }).make("PairForm", Pair)
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            PairForm.Form(h, {
              onEmit: { Submitted: () => Message.Sent() },
              props: { initial: { a: "x", b: "y" } },
              view: ({ root, submit }) =>
                root(h.form).children(
                  PairForm.Input(h, "a"),
                  PairForm.Errors(h),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(summary).toHaveText("")
        yield* play.click(save)
        yield* play.expect(summary).toHaveAttributes({ id: /./, tabindex: "-1", "aria-live": "polite" })
        yield* play.expect(summary).toHaveText(`The form includes errors${tooShort}: A${tooShort}: B`)
        const id = play.root.query(textbox("A"))?.attrs?.["id"] ?? assert.fail("no id")
        yield* play.expect(link(`${tooShort}: A`)).toHaveAttribute("href", `#${id}`)
        yield* play.expect(link(`${tooShort}: B`)).toBeAbsent()
      }))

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
              view: ({ root, submit }) =>
                root(h.form).children(PairForm.Errors(h), submit(h.button).children("Save"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Cognome/)
      }))

    it.effect("switches language at runtime without losing the draft or showing stale errors", () =>
      Effect.gen(function*() {
        const Fields = Schema.Struct({ a: Text, note: Schema.NullOr(Schema.String) })
        const LiveForm = OmegaForm.init({ trans: { "form.optional": "if needed" } }).make("LiveForm", Fields, {
          i18nNamespace: "live"
        })
        const italian: OmegaForm.Messages = {
          "live.fields.a": "Nome",
          "live.fields.note": "Nota",
          "form.includes_error": "Il modulo contiene errori",
          "form.optional": "opzionale",
          "validation.string.minLength": ({ minLength }) => `Almeno ${minLength} caratteri`
        }
        const SwitchMessage = UiSchema.TaggedEnum({ Sent: {}, ClickedLocale: { locale: Schema.Literals(["en", "it"]) } })
        const Page = Html.component({ name: "Page", model: Schema.Literals(["en", "it"]), message: SwitchMessage }).make({
          init: () => "en",
          update: {
            Sent: ($) => $.model,
            ClickedLocale: (_, { locale }) => locale
          },
          view: (h, locale) =>
            h.div(
              h.button.attr("type", "button").on("click", SwitchMessage.ClickedLocale({ locale: "it" })).children("IT"),
              h.button.attr("type", "button").on("click", SwitchMessage.ClickedLocale({ locale: "en" })).children("EN"),
              LiveForm.Form(h, {
                props: { trans: locale === "it" ? italian : undefined },
                onEmit: { Submitted: () => SwitchMessage.Sent() },
                view: ({ root, submit }) =>
                  root(h.form).children(
                    LiveForm.Input(h, "a"),
                    LiveForm.Input(h, "note"),
                    LiveForm.Errors(h),
                    submit(h.button).children("Save")
                  )
              })
            )
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(textbox("Note (if needed)")).toExist()
        yield* play.type(textbox("A"), "x")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/The form includes errors.*A.*Enter at least 2 characters/)

        yield* play.click(button("IT"))
        yield* play.expect(textbox("Nome")).toHaveValue("x")
        yield* play.expect(textbox("Nota (opzionale)")).toExist()
        yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Nome.*Almeno 2 caratteri/)

        // Re-submitting the unchanged draft (cached by reference) still formats in the active language.
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Il modulo contiene errori.*Nome.*Almeno 2 caratteri/)

        yield* play.click(button("EN"))
        yield* play.expect(textbox("A")).toHaveValue("x")
        yield* play.expect(textbox("Note (if needed)")).toExist()
        yield* play.expect(summary).toHaveText(/The form includes errors.*A.*Enter at least 2 characters/)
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
          view: ({ root, submit }) =>
            root(h.form).children(
              SavedForm.Input(h, "a"),
              SavedForm.Input(h, "b"),
              SavedForm.Errors(h),
              SavedForm.Status(h),
              submit(h.button).children("Save")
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
}
