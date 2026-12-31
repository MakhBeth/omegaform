import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Redacted, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.init()
const Text = Schema.String.check(Schema.isMinLength(2))

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const save = HtmlLocator.role("button", { name: "Save" })

const NameForm = form.make("NameForm", Schema.Struct({ name: Text }))
const named = Locator.attr("name", "name")

const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const page = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

const idOf = (root: Pick<TestHost.TestRoot<unknown, never, unknown>, "query">, text: string) =>
  root.query(Locator.text(text, { exact: true }))?.attrs?.["id"] ?? assert.fail(`no id on ${text}`)

const pageOf = (
  options: { readonly hint?: string; readonly tip?: string; readonly attrs?: OmegaForm.ControlAttributes }
) =>
  Html.component(page).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      NameForm.Form(h, {
        props: { initial: { name: "a" } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(NameForm.Input(h, "name", options), submit(h.button).children("Save"))
      })
  })

layer(TestHost.layer(), { buildPerTest: true })("Input", (it) => {
  it.effect("is named by its visible label", () =>
    Effect.gen(function*() {
      const User = form.make("UserForm", Schema.Struct({
        name: Schema.NonEmptyString,
        birthday: Schema.NonEmptyString,
        nick: Schema.String,
        motto: Schema.String
      }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          User.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(
                User.Input(h, "name"),
                User.Input(h, "birthday", { label: "Born" }),
                User.Input(h, "nick"),
                User.Input(h, "motto", { required: true })
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-required", "true")
      yield* play.expect(textbox("Born")).toHaveAttribute("aria-required", "true")
      yield* play.expect(textbox("Nick (optional)")).toHaveAttribute("aria-required", false)
      yield* play.expect(textbox("Motto")).toHaveAttribute("aria-required", "true")
      yield* play.expect(textbox("Name")).toHaveAttribute("required", false)
    }))

  it.effect("takes the label it is given over a translation, and that over the name", () =>
    Effect.gen(function*() {
      const Labelled = OmegaForm.init({
        trans: (key) => key.startsWith("general.fields.") ? `Translated ${key.split(".").at(-1)}` : undefined
      }).make("LabelledForm", Schema.Struct({ given: Text, translated: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          Labelled.Form(h, {
            view: ({ root }) =>
              root(h.form).children(Labelled.Input(h, "given", { label: "Given" }), Labelled.Input(h, "translated"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("Given")).toHaveCount(1)
      yield* play.expect(textbox("Translated translated")).toHaveCount(1)
    }))

  it.effect("translates the optional suffix", () =>
    Effect.gen(function*() {
      const Italian = OmegaForm.init({
        trans: (key) => key === "form.optional" ? "opzionale" : undefined
      }).make("ItalianForm", Schema.Struct({ nick: Schema.NullOr(Schema.String) }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          Italian.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) => root(h.form).children(Italian.Input(h, "nick"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("Nick (opzionale)")).toExist()
    }))

  it.effect("links its first error", () =>
    Effect.gen(function*() {
      const Code = Schema.String.check(
        Schema.isMinLength(5),
        Schema.makeFilter((code: string) => code.startsWith("IT") || "Must start with IT")
      )
      const CodeForm = form.make("CodeForm", Schema.Struct({ code: Code }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          CodeForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(CodeForm.Input(h, "code"), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("Code"), "DE1")
      yield* play.click(save)
      yield* play.expect(textbox("Code")).toHaveAttributes({ "aria-invalid": "true", "aria-describedby": /./ })
      yield* play.expect(Locator.text("Enter at least 5 characters")).toExist()
      yield* play.expect(Locator.text("Must start with IT")).toBeAbsent()
    }))

  it.effect("empties a nullable field to null", () =>
    Effect.gen(function*() {
      const NickForm = form.make("NickForm", Schema.Struct({ nick: Schema.NullOr(Schema.String) }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          NickForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(NickForm.Input(h, "nick"), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("Nick (optional)"), "ada")
      yield* play.type(textbox("Nick (optional)"), "")
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { nick: null } })])
    }))

  it.effect("reads a row that already exists", () =>
    Effect.gen(function*() {
      const RowsForm = form.make("RowsForm", Schema.Struct({ rows: Schema.Array(Schema.Struct({ text: Text })) }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          RowsForm.Form(h, {
            props: { initial: { rows: [{ text: "existing" }] } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) => root(h.form).children(RowsForm.Input(h, "rows.0.text"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(textbox("Text")).toHaveValue("existing")
    }))

  it.effect("shows a Redacted field like any other, and decodes it", () =>
    Effect.gen(function*() {
      const Password = Schema.RedactedFromValue(Schema.String)
      const Secrets = Schema.Struct({
        password: Password,
        card: Schema.RedactedFromValue(Schema.Struct({ pin: Schema.String })),
        emptyOr: Schema.Union([Schema.Literal(""), Password])
      })
      const SecretsForm = form.make("SecretsForm", Secrets)
      const sent: Array<typeof Secrets.Type> = []
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          SecretsForm.Form(h, {
            onEmit: {
              Submitted: ({ value }) => {
                sent.push(value)
                return Emitted.Sent({ value: null })
              }
            },
            view: ({ root, submit }) =>
              root(h.form).children(
                SecretsForm.Input(h, "password"),
                SecretsForm.Input(h, "card.pin"),
                SecretsForm.Input(h, "emptyOr"),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(Locator.attr("type", "text")).toHaveCount(3)
      yield* play.type(Locator.attr("name", "password"), "hunter2")
      yield* play.type(Locator.attr("name", "card.pin"), "1234")
      yield* play.type(Locator.attr("name", "emptyOr"), "secret")
      yield* play.click(save)
      assert.lengthOf(sent, 1)
      assert.isTrue(Redacted.isRedacted(sent[0]?.password))
      assert.strictEqual(Redacted.value(sent[0]!.password), "hunter2")
      assert.deepStrictEqual(Redacted.value(sent[0]!.card), { pin: "1234" })
      assert.isTrue(Redacted.isRedacted(sent[0]?.emptyOr))
    }))

  it.effect("checks on blur only when asked", () =>
    Effect.gen(function*() {
      const PairForm = form.make("PairForm", Schema.Struct({ a: Text, b: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          PairForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(PairForm.Input(h, "a", { validateOnBlur: true }), PairForm.Input(h, "b"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      for (const name of ["B", "A"]) {
        yield* play.focus(textbox(name))
        yield* play.type(textbox(name), "x")
        yield* play.blur(textbox(name))
      }
      yield* play.expect(textbox("A")).toHaveAttribute("aria-invalid", "true")
      yield* play.expect(textbox("B")).toHaveAttribute("aria-invalid", false)
    }))

  it.effect("keeps two forms on one page apart", () =>
    Effect.gen(function*() {
      const Left = form.make("LeftForm", Schema.Struct({ name: Schema.String }))
      const Right = form.make("RightForm", Schema.Struct({ name: Schema.String }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          h.main(
            Left.Form(h, {
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root }) => root(h.form).children(Left.Input(h, "name", { label: "Left" }))
            }),
            Right.Form(h, {
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root }) => root(h.form).children(Right.Input(h, "name", { label: "Right" }))
            })
          )
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.type(textbox("Left (optional)"), "ada")
      yield* play.expect(textbox("Left (optional)")).toHaveValue("ada")
      yield* play.expect(textbox("Right (optional)")).toHaveValue("")
    }))

  it.effect("shows a hint and links it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf({ hint: "As on your passport" }), {})
      const hintId = idOf(play.root, "As on your passport")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", hintId)
      yield* play.click(save)
      const errorId = idOf(play.root, "Enter at least 2 characters")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", `${hintId} ${errorId}`)
      yield* play.type(textbox("Name"), "ada")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", hintId)
    }))

  it.effect("passes attrs to the control", () =>
    Effect.gen(function*() {
      const attrs = { autocomplete: "postal-code", placeholder: "e.g. 20121", class: "short" } as const
      const play = yield* HtmlPlay.make(pageOf({ attrs }), {})
      yield* play.expect(textbox("Name")).toHaveAttributes(attrs)
    }))

  it.effect("sets the typing defaults, which attrs replaces or removes", () =>
    Effect.gen(function*() {
      const attrs = { spellcheck: "true", autocorrect: undefined } as const
      const play = yield* HtmlPlay.make(pageOf({ attrs }), {})
      yield* play.expect(textbox("Name")).toHaveAttributes({
        type: "text",
        autocapitalize: "none",
        autocorrect: false,
        spellcheck: "true"
      })
    }))

  it.effect("keeps id, name and value", () =>
    Effect.gen(function*() {
      const attrs = Object.fromEntries([["ID", "x"], ["Name", "y"], ["VALUE", "v"]])
      const play = yield* HtmlPlay.make(pageOf({ attrs }), {})
      yield* play.expect(textbox("Name")).toHaveAttributes({ name: "name", value: false })
      yield* play.expect(textbox("Name")).toHaveValue("a")
    }))

  it.effect("lets attrs override what OmegaForm sets", () =>
    Effect.gen(function*() {
      const attrs = { type: "search", required: "", disabled: "", "aria-invalid": "false" } as const
      const play = yield* HtmlPlay.make(pageOf({ attrs }), {})
      yield* play.expect(named).toHaveAttributes({ type: "search", required: "" })
      yield* play.expect(named).toBeDisabled()
      yield* play.click(save)
      yield* play.expect(Locator.text("Enter at least 2 characters")).toExist()
      yield* play.expect(named).toHaveAttribute("aria-invalid", "false")
    }))

  it.effect("shows a tip after the control and links it last", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf({ hint: "At least 2 characters", tip: "Use your full name" }), {})
      const hintId = idOf(play.root, "At least 2 characters")
      const tipId = idOf(play.root, "Use your full name")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", `${hintId} ${tipId}`)
      yield* play.click(save)
      const errorId = idOf(play.root, "Enter at least 2 characters")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", `${hintId} ${errorId} ${tipId}`)
    }))

  it.effect("joins aria-describedby", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf({ hint: "h", attrs: { "aria-describedby": "z" } }), {})
      const hintId = idOf(play.root, "h")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", `${hintId} z`)
      yield* play.click(save)
      const errorId = idOf(play.root, "Enter at least 2 characters")
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", `${hintId} ${errorId} z`)
    }))

  it.effect("keeps the focus when the hint takes the place of the error", () =>
    Effect.gen(function*() {
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          NameForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ field, root, submit }) =>
              root(h.form).children(
                NameForm.Input(h, "name", field("name").errors.length > 0 ? {} : { hint: "h" }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(save)
      yield* play.expect(Locator.text("h", { exact: true })).toBeAbsent()
      yield* play.focus(textbox("Name"))
      yield* play.type(textbox("Name"), "ada")
      yield* play.expect(Locator.text("h", { exact: true })).toExist()
      yield* play.expect(textbox("Name")).toBeFocused()
    }))

  it.effect("keeps an empty error element when the field has no error", () =>
    Effect.gen(function*() {
      const error = Locator.attr("data-omega-form", "error")
      const play = yield* HtmlPlay.make(pageOf({}), {})
      const before = play.root.query(error) ?? assert.fail("no error element")
      assert.strictEqual(before.children?.length ?? 0, 0)
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", false)
      yield* play.click(save)
      yield* play.expect(error).toHaveText("Enter at least 2 characters")
      const during = play.root.query(error) ?? assert.fail("no error element")
      assert.strictEqual(during.attrs?.["id"], before.attrs?.["id"])
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", before.attrs?.["id"] ?? assert.fail("no id"))
      yield* play.type(textbox("Name"), "ada")
      const after = play.root.query(error) ?? assert.fail("no error element")
      assert.strictEqual(after.children?.length ?? 0, 0)
      assert.strictEqual(after.attrs?.["id"], before.attrs?.["id"])
      yield* play.expect(textbox("Name")).toHaveAttribute("aria-describedby", false)
    }))
})

let answer = Deferred.makeUnsafe<null, OmegaForm.Rejected>()

class SaveName extends Command.Service<SaveName>()("SaveName", {
  args: {},
  success: Schema.Null,
  error: OmegaForm.Rejected
}) {
  static readonly layer = Layer.fresh(this.toLayer(() => Effect.suspend(() => Deferred.await(answer))))
}

const SavedForm = form.make("SavedForm", Schema.Struct({ name: Schema.String }), { save: () => SaveName.make({}) })

layer(Layer.mergeAll(TestHost.layer(), SaveName.layer), { buildPerTest: true })("Input of a saving form", (it) => {
  it.effect("is disabled until the save ends", () =>
    Effect.gen(function*() {
      answer = Deferred.makeUnsafe()
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          SavedForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(SavedForm.Input(h, "name"), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(save)
      yield* play.expect(named).toBeDisabled()
      yield* Deferred.succeed(answer, null)
      yield* play.expect(named).toHaveAttribute("disabled", false)
    }))
})
