// What a submit hands out and what the page can tell about it, in a form of modules and in `OmegaForm`.
import { inspect } from "node:util"
import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Layer, Logger, Redacted, Result, Schema } from "effect"
import { Command } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Draft from "../../src/Draft.ts"
import * as Form from "../../src/Form.ts"
import { OmegaForm } from "../../src/index.ts"
import * as Input from "../../src/Input.ts"
import * as Messages from "../../src/Messages.ts"

const button = (name: string) => HtmlLocator.role("button", { name })
const [save, reset] = [button("Save"), button("Reset")]
const valid = Locator.tag("output")

class Save extends Command.Service<Save>()("Save", { success: Schema.Void, error: Form.Rejected }) {
  static readonly layer = this.toLayer(() => Effect.void)
}

describe("a secret", () => {
  const Login = Schema.Struct({
    password: Schema.Redacted(Schema.NonEmptyString),
    keys: Schema.Array(Schema.Struct({ key: Schema.Redacted(Schema.NonEmptyString) }))
  })
  type Login = typeof Login.Type
  const initial = {
    password: Redacted.make("hunter2"),
    keys: [{ key: Redacted.make("one") }, { key: Redacted.make("two") }]
  }
  const all = ["hunter2", "one", "two"]

  /** Reads the secrets and wipes them, as an app does that is done with them. */
  const used = ({ keys, password }: Login) =>
    [password, ...keys.map(({ key }) => key)].map((secret) => {
      const text = Redacted.value(secret)
      Redacted.wipeUnsafe(secret)
      return text
    })

  layer(Layer.mergeAll(TestHost.layer(), Save.layer), { buildPerTest: true })("goes out anew with each submit, also in rows", (it) => {
    const emitted: Array<ReadonlyArray<string>> = []
    const Bare = Form.make("BareForm", Login).pipe(Form.withMessages(Messages.english))
    const Small = Form.withSecrets(Bare)
    const Saving = Form.withSave(Small, (value) => {
      emitted.push(used(value))
      return Save.make()
    })
    const Big = OmegaForm.make("BigForm", Login)
    const BigSaving = OmegaForm.make("BigSavingForm", Login, {
      save: (value) => {
        emitted.push(used(value))
        return Save.make()
      }
    })
    const props = { initial }

    const quiet = { name: "Page", model: Schema.Null, message: Schema.Array(Schema.String) } as const
    const update = ($: { readonly model: null }, texts: ReadonlyArray<string>) => {
      if (texts.length > 0) emitted.push(texts)
      return $.model
    }

    it.effect("from Form.make", () =>
      Effect.gen(function*() {
        const Page = Html.component(quiet).make({
          init: () => null,
          update,
          view: (h) =>
            Small(h, {
              props,
              onEmit: { Submitted: ({ value }) => used(value) },
              view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save"))
            })
        })
        emitted.length = 0
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.click(save)
        assert.deepStrictEqual(emitted, [all, all])
      }))

    it.effect("from Form.make, after it was saved", () =>
      Effect.gen(function*() {
        const Page = Html.component(quiet).make({
          init: () => null,
          update,
          view: (h) =>
            Saving(h, {
              props,
              onEmit: { Submitted: () => [] },
              view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save"))
            })
        })
        emitted.length = 0
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.click(save)
        assert.deepStrictEqual(emitted, [all, all])
      }))

    it.effect("from OmegaForm", () =>
      Effect.gen(function*() {
        const Page = Html.component(quiet).make({
          init: () => null,
          update,
          view: (h) =>
            Big.Form(h, {
              props,
              onEmit: { Submitted: ({ value }) => used(value) },
              view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save"))
            })
        })
        emitted.length = 0
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.click(save)
        assert.deepStrictEqual(emitted, [all, all])
      }))

    it.effect("from OmegaForm, after it was saved", () =>
      Effect.gen(function*() {
        const Page = Html.component(quiet).make({
          init: () => null,
          update,
          view: (h) =>
            BigSaving.Form(h, {
              props,
              onEmit: { Submitted: () => [] },
              view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save"))
            })
        })
        emitted.length = 0
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.click(save)
        assert.deepStrictEqual(emitted, [all, all])
      }))
  })

  it("goes out anew with each check of a draft without a form", () => {
    const draft = Draft.make(Login, initial)
    for (const _ of [1, 2]) assert.deepStrictEqual(used(Result.getOrThrow(Draft.check(draft))), all)
  })
})

describe("the page around a form without generated fields", () => {
  const Text = Schema.String.check(Schema.isMinLength(2))
  // `code` is on no page here.
  const Pair = Schema.Struct({ a: Text, b: Text, code: Text })
  const Small = Form.make("SmallForm", Pair).pipe(Form.withMessages(Messages.english))
  const Big = OmegaForm.make("PairForm", Pair)
  const page = (sent: Array<unknown>) => ({
    component: Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }),
    init: () => null,
    update: ($: { readonly model: null }, value: unknown) => {
      sent.push(value)
      return $.model
    }
  })
  const forms = {
    "Form.make": (code: string, sent: Array<unknown>) => {
      const { component, ...rest } = page(sent)
      return component.make({
        ...rest,
        view: (h) =>
          Small(h, {
            props: { initial: { code } },
            onEmit: { Submitted: ({ value }) => value },
            view: (form) =>
              form.root(h.form).children(
                Input.text(form, "a"),
                Input.text(form, "b"),
                h.output(String(Form.isValid(form))),
                Form.reset(form)(h.button).children("Reset"),
                form.submit(h.button).children("Save")
              )
          })
      })
    },
    OmegaForm: (code: string, sent: Array<unknown>) => {
      const { component, ...rest } = page(sent)
      return component.make({
        ...rest,
        view: (h) =>
          Big.Form(h, {
            props: { initial: { code } },
            onEmit: { Submitted: ({ value }) => value },
            view: ({ isValid, reset, root, submit }) =>
              root(h.form).children(
                Big.Input(h, "a"),
                Big.Input(h, "b"),
                h.output(String(isValid)),
                reset(h.button).children("Reset"),
                submit(h.button).children("Save")
              )
          })
      })
    }
  }
  const [a, b] = [HtmlLocator.role("textbox", { name: "A" }), HtmlLocator.role("textbox", { name: "B" })]

  layer(TestHost.layer(), { buildPerTest: true })("knows from isValid", (it) => {
    for (const [name, make] of Object.entries(forms)) {
      it.effect(`nothing until the values are checked: ${name}`, () =>
        Effect.gen(function*() {
          const sent: Array<unknown> = []
          const play = yield* HtmlPlay.make(make("ok", sent), {})
          yield* play.expect(valid).toHaveText("undefined")
          yield* play.type(a, "x")
          yield* play.expect(valid).toHaveText("undefined")
          yield* play.click(save)
          yield* play.expect(valid).toHaveText("false")
          yield* play.type(a, "ok")
          yield* play.expect(valid).toHaveText("false")
          yield* play.type(b, "ok")
          yield* play.expect(valid).toHaveText("true")
          yield* play.type(b, "x")
          yield* play.expect(valid).toHaveText("undefined")
          yield* play.click(save)
          yield* play.expect(valid).toHaveText("false")
          yield* play.click(reset)
          yield* play.expect(valid).toHaveText("undefined")
          assert.deepStrictEqual(sent, [])
        }))

      it.effect(`that a field which isn't on the page stops the submit: ${name}`, () =>
        Effect.gen(function*() {
          const sent: Array<unknown> = []
          const play = yield* HtmlPlay.make(make("x", sent), {})
          yield* play.type(a, "ok")
          yield* play.type(b, "ok")
          yield* play.click(save)
          yield* play.expect(valid).toHaveText("false")
          assert.deepStrictEqual(sent, [])
        }))

      it.effect(`that it is right, with the value sent once: ${name}`, () =>
        Effect.gen(function*() {
          const sent: Array<unknown> = []
          const play = yield* HtmlPlay.make(make("ok", sent), {})
          yield* play.type(a, "ok")
          yield* play.type(b, "ok")
          yield* play.click(save)
          yield* play.expect(valid).toHaveText("true")
          assert.deepStrictEqual(sent, [{ a: "ok", b: "ok", code: "ok" }])
        }))
    }
  })
})

layer(TestHost.layer())("a form with rows", (it) => {
  it.effect("tells from isValid what the check says after the row with the only error is gone", () =>
    Effect.gen(function*() {
      const Name = Schema.String.check(Schema.isMinLength(2))
      const Team = OmegaForm.make("TeamForm", Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Name })), code: Name }))
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Team.Form(h, {
            props: { initial: { people: [{ name: "" }], code: "ok" } },
            view: ({ array, isValid, root, submit }) =>
              root(h.form).children(
                array("people").rows.map((row) => row.root(h.div).children(row.remove(h.button).children("Remove"))),
                h.output(String(isValid)),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(save)
      yield* play.expect(valid).toHaveText("false")
      yield* play.click(HtmlLocator.role("button", { name: "Remove" }))
      yield* play.expect(valid).toHaveText("true")
    }))
})

describe("a form with a file, which the server draws", () => {
  const Upload = Schema.Struct({ name: Schema.String, files: Schema.Array(Schema.File) })
  const initial = { name: "Ada", files: [new File(["x"], "x.txt")] }
  const Small = Form.make("SmallForm", Upload).pipe(Form.withMessages(Messages.english))
  const [Hydrated, Posting] = [Form.withHydration(Small), Form.withPosts(Small)]
  const Big = OmegaForm.make("BigForm", Upload)
  const quiet = { name: "Page", model: Schema.Null, message: Schema.Never } as const
  const still = { init: () => null, update: ($: { readonly model: null }) => $.model }
  const pages = {
    withHydration: Html.component(quiet).make({
      ...still,
      view: (h) => Hydrated(h, { props: { initial }, view: (form) => form.root(h.form).children(Input.text(form, "name")) })
    }),
    withPosts: Html.component(quiet).make({
      ...still,
      view: (h) => Posting(h, { props: { initial }, view: (form) => form.root(h.form).children(Input.text(form, "name")) })
    }),
    OmegaForm: Html.component(quiet).make({
      ...still,
      view: (h) => Big.Form(h, { props: { initial }, view: ({ root }) => root(h.form).children(Big.Input(h, "name")) })
    })
  }
  for (const [name, page] of Object.entries(pages)) {
    it.effect(`is on the page, and the log says why its state isn't: ${name}`, () =>
      Effect.gen(function*() {
        const said: Array<unknown> = []
        const logger = Logger.make(({ message }) => void said.push(message))
        const { failures, html, state } = yield* HtmlServer.renderToHtml(page, {}).pipe(
          Effect.provide(Logger.layer([logger]))
        )
        assert.deepStrictEqual(failures, [])
        assert.include(html, "value=\"Ada\"")
        assert.lengthOf(state["~deferred"] ?? [], 1)
        assert.include(inspect(said, { depth: 9 }), "files.0")
        assert.include(inspect(said, { depth: 9 }), "such as a file")
      }))
  }
})
