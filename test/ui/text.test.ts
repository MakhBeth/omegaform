import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { vi } from "vitest"
import { OmegaForm } from "../../src/index.ts"
import type { Builtins, ControlAttributes } from "../../src/ui/renderer.ts"

const form = OmegaForm.init()

const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const page = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

const NameForm = form.make("NameForm", Schema.Struct({ name: Schema.NonEmptyString }))
// Named like `NameForm` so that both have one type.
const EmailForm = form.make("NameForm", Schema.Struct({ name: Schema.String.annotate({ format: "email" }) }))

const control = Locator.attr("name", "name")
const typing = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" }
const noTyping = { autocapitalize: false, autocorrect: false, spellcheck: false } as const

type Options =
  | { readonly kind?: undefined; readonly attrs?: ControlAttributes }
  | { readonly kind: keyof Builtins; readonly attrs?: ControlAttributes }

const pageOf = (
  form: typeof NameForm,
  options: Options,
  initial?: { readonly name: string }
) =>
  Html.component(page).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      form.Form(h, {
        props: initial === undefined ? {} : { initial },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root }) => root(h.form).children(
          options.kind === undefined ? form.Input(h, "name", options) : form.Input(h, "name", options)
        )
      })
  })

interface Row {
  readonly title: string
  readonly options: Options
  readonly email?: true
  readonly tag: "input" | "textarea"
  readonly attributes: Readonly<Record<string, string | false>>
}

const rows: ReadonlyArray<Row> = [
  { title: "a plain string", options: {}, tag: "input", attributes: { type: "text", ...typing } },
  {
    title: "an email format",
    options: {},
    email: true,
    tag: "input",
    attributes: { type: "email", autocomplete: "email", ...typing }
  },
  {
    title: "an email format without autocomplete",
    options: { attrs: { autocomplete: undefined } },
    email: true,
    tag: "input",
    attributes: { type: "email", autocomplete: false }
  },
  {
    title: "password",
    options: { kind: "password" },
    tag: "input",
    attributes: { type: "password", autocomplete: false, ...typing }
  },
  { title: "textarea", options: { kind: "textarea" }, tag: "textarea", attributes: { type: false, ...typing } },
  { title: "tel", options: { kind: "tel" }, tag: "input", attributes: { type: "tel", autocomplete: "tel", ...typing } },
  { title: "url", options: { kind: "url" }, tag: "input", attributes: { type: "url", autocomplete: "url", ...typing } },
  { title: "search", options: { kind: "search" }, tag: "input", attributes: { type: "search", ...typing } },
  { title: "color", options: { kind: "color" }, tag: "input", attributes: { type: "color", ...noTyping } },
  {
    title: "textarea with attrs",
    options: { kind: "textarea", attrs: { spellcheck: "true" } },
    tag: "textarea",
    attributes: { spellcheck: "true" }
  }
]

layer(TestHost.layer(), { buildPerTest: true })("the text inputs", (it) => {
  for (const { attributes, email, options, tag, title } of rows) {
    it.effect(`draws ${title}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(email ? EmailForm : NameForm, options), {})
        assert.strictEqual(play.root.query(control)?.tag, tag)
        yield* play.expect(control).toHaveAttributes(attributes)
      }))
  }

  it.effect("draws a value of another type as empty", () =>
    Effect.gen(function*() {
      // SAFETY: data from outside the form may not match its type, which is what is checked here.
      const initial = { name: 123 as never }
      const play = yield* HtmlPlay.make(pageOf(NameForm, {}, initial), {})
      yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveValue("")
    }))

  it.effect("warns once for a kind it doesn't know", () =>
    Effect.gen(function*() {
      const warn = yield* Effect.acquireRelease(
        Effect.sync(() => vi.spyOn(console, "warn").mockImplementation(() => {})),
        (spy) => Effect.sync(() => spy.mockRestore())
      )
      // SAFETY: the compiler refuses the kind, which can still arrive at runtime.
      const play = yield* HtmlPlay.make(pageOf(NameForm, { kind: "nope" as never }), {})
      yield* play.type(control, "a")
      yield* play.type(control, "ab")
      yield* play.expect(control).toHaveAttribute("type", "text")
      assert.strictEqual(warn.mock.calls.length, 1)
      assert.include(String(warn.mock.calls[0]), "\"nope\"")
    }))

  it.effect("doesn't take a property of every object for a kind", () =>
    Effect.gen(function*() {
      const warn = yield* Effect.acquireRelease(
        Effect.sync(() => vi.spyOn(console, "warn").mockImplementation(() => {})),
        (spy) => Effect.sync(() => spy.mockRestore())
      )
      const Fresh = form.make("NameForm", Schema.Struct({ name: Schema.String }))
      // SAFETY: the compiler refuses the kind, which can still arrive at runtime.
      const play = yield* HtmlPlay.make(pageOf(Fresh, { kind: "toString" as never }), {})
      yield* play.expect(control).toHaveAttribute("type", "text")
      assert.strictEqual(warn.mock.calls.length, 1)
    }))

  it.effect("edits and submits through every text kind", () =>
    Effect.gen(function*() {
      const typed = {
        string: " Ada ",
        email: "Ada@Example.IT",
        password: "Hunter 2",
        textarea: "two\nlines",
        tel: "+39 02 1234",
        url: "example.org",
        search: "effect",
        color: "#ff0000",
        unknown: "?"
      } as const
      const EveryForm = form.make(
        "EveryForm",
        Schema.Struct({
          string: Schema.String,
          email: Schema.String,
          password: Schema.String,
          textarea: Schema.String,
          tel: Schema.String,
          url: Schema.String,
          search: Schema.String,
          color: Schema.String,
          unknown: Schema.String
        })
      )
      // SAFETY: the keys of `typed` are the ones of the object.
      const kinds = Object.keys(typed) as Array<keyof typeof typed>
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          EveryForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                ...kinds.map((kind) => EveryForm.Input(h, kind, { kind })),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      for (const kind of kinds) yield* play.type(Locator.attr("name", kind), typed[kind])
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: typed })])
    }))
})
