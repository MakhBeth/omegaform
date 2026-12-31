import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { pendingDate } from "../../src/core/date.ts"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const form = OmegaForm.init()
  const Text = Schema.String.check(Schema.isMinLength(2))
  const Pair = Schema.Struct({ a: Text, b: Text })
  const tooShort = /at least 2 characters/

  const textbox = (name: string) => HtmlLocator.role("textbox", { name })
  const button = (name: string) => HtmlLocator.role("button", { name })
  const output = HtmlLocator.role("status")
  const error = Locator.testId("error")
  const [a, b, save, reset] = [textbox("a"), textbox("b"), button("Save"), button("Reset")] as const
  const [title, priority, clear] = [textbox("title"), textbox("priority"), button("Clear")] as const
  const summary = HtmlLocator.role("alert")

  const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
  const quiet = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

  const PairForm = form.make("PairForm", Pair)

  const PairPage = Html.component({
    ...quiet,
    props: Schema.Struct({ guide: Schema.optional(Schema.Boolean), initial: Schema.optional(Pair) })
  }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      PairForm.Form(h, {
        props: { initial: h.props.initial },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ field, isDirty, isValid, reset, root, submit, submitted }) => {
          const first = field("a", { validateOnBlur: h.props.guide })
          const second = field("b")
          return root(h.form).children(
            first.input(h.input.attr("aria-label", "a")),
            h.p.attrs({ id: first.errorId, "data-testid": "error" }).children(first.errors.join(" ")),
            h.span.attr("data-testid", "value").children(first.value),
            second.input(h.input.attr("aria-label", "b")),
            h.output(`${isValid} ${isDirty} ${submitted}`),
            reset(h.button).children("Reset"),
            submit(h.button).children("Save")
          )
        }
      })
  })

  const TodoForm = form.make(
    "TodoForm",
    Schema.Struct({
      title: Text,
      priority: Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("Medium")))
    })
  )

  const TodoPage = Html.component(quiet).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      TodoForm.Form(h, {
        props: { initial: { title: "Old", priority: "High" } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ clear, field, isDirty, reset, root, submit, submitted }) => {
          const first = field("title")
          return root(h.form).children(
            first.input(h.input.attr("aria-label", "title")),
            h.p.attr("data-testid", "error").children(first.errors.join(" ")),
            field("priority").input(h.input.attr("aria-label", "priority")),
            TodoForm.Errors(h),
            h.output(`${isDirty} ${submitted}`),
            clear(h.button).children("Clear"),
            reset(h.button).children("Reset"),
            submit(h.button).children("Save")
          )
        }
      })
  })

  layer(TestHost.layer(), { buildPerTest: true })("Form", (it) => {
    it.effect("shows what is typed", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, {})
        yield* play.type(a, "hello")
        yield* play.expect(Locator.testId("value")).toHaveText("hello")
        yield* play.expect(a).toHaveValue("hello")
        yield* play.expect(output).toHaveText("undefined true false")
      }))

    it.effect("emits the decoded value once", () =>
      Effect.gen(function*() {
        const Count = form.make("CountForm", Schema.Struct({ n: Schema.FiniteFromString }))
        const Page = Html.component(quiet).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            Count.Form(h, {
              props: { initial: { n: "42" } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { n: 42 } })])
      }))

    it.effect("keeps the draft and names the error when it does not decode", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, {})
        yield* play.type(a, "x")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(a).toHaveValue("x")
        yield* play.expect(a).toHaveAttribute("aria-invalid", "true")
        yield* play.expect(a).toHaveAttribute("aria-describedby", /./)
        yield* play.expect(error).toHaveText(tooShort)
        yield* play.expect(output).toHaveText("false true true")

        yield* play.focus(a)
        yield* play.blur(a)
        yield* play.expect(error).toHaveText(tooShort)
      }))

    it.effect("leaves an unfinished date out of the values", () =>
      Effect.gen(function*() {
        const unfinished = pendingDate({ day: "3", month: "", year: "" })
        const custom = OmegaForm.init({
          inputs: {
            half: OmegaForm.renderer<string>((h, field) =>
              // Only the built-in renderer of dates writes one.
              h.button.on("click", field.change(unfinished as never)).children("Half")
            )
          }
        })
        const Born = custom.make("BornForm", Schema.Struct({ name: Schema.String, born: Schema.String }))
        const Page = Html.component(quiet).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            Born.Form(h, {
              props: { initial: { name: "Ada", born: "2026-01-01" } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root, values }) =>
                root(h.form).children(Born.Input(h, "born", { kind: "half" }), h.output(JSON.stringify(values)))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(output).toHaveText("{\"name\":\"Ada\",\"born\":\"2026-01-01\"}")
        yield* play.click(button("Half"))
        yield* play.expect(output).toHaveText("{\"name\":\"Ada\"}")
      }))

    it.effect("decodes once per draft, whoever reads it", () =>
      Effect.gen(function*() {
        let runs = 0
        const Counted = Schema.String.check(Schema.makeFilter((value: string) => {
          if (value !== "") runs++
          return true
        }))
        const CountedForm = form.make("CountedForm", Schema.Struct({ a: Counted, b: Text }))
        const Page = Html.component(quiet).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            CountedForm.Form(h, {
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ field, isValid, root, submit, values }) =>
                root(h.form).children(
                  field("a").input(h.input.attr("aria-label", "a")),
                  field("b").input(h.input.attr("aria-label", "b")),
                  h.output(`${isValid} ${values.a ?? ""}`),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.type(a, "x")
        yield* play.type(b, "y")
        assert.strictEqual(runs, 0)
        yield* play.click(save)
        assert.strictEqual(runs, 1)
        yield* play.type(b, "yes")
        assert.strictEqual(runs, 2)
        yield* play.click(save)
        assert.strictEqual(runs, 2)
        assert.lengthOf(play.root.emitted, 1)
      }))

    it.effect("revalidates after a failed submit", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, {})
        yield* play.click(save)
        yield* play.expect(a).toHaveAttribute("aria-invalid", "true")
        yield* play.type(a, "ok")
        yield* play.expect(a).toHaveAttribute("aria-invalid", false)
        yield* play.expect(b).toHaveAttribute("aria-invalid", "true")
        yield* play.expect(output).toHaveText("false true true")
        yield* play.type(b, "ok")
        yield* play.expect(output).toHaveText("true true true")
      }))

    it.effect("checks on blur a field that drives the UI, once edited", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, { guide: true })
        yield* play.focus(a)
        yield* play.blur(a)
        yield* play.expect(output).toHaveText("undefined false false")
        yield* play.focus(a)
        yield* play.type(a, "x")
        yield* play.blur(a)
        yield* play.expect(a).toHaveAttribute("aria-invalid", "true")
        yield* play.expect(b).toHaveAttribute("aria-invalid", false)
        yield* play.expect(output).toHaveText("false true false")
      }))

    it.effect("checks no other field on blur", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, {})
        yield* play.focus(a)
        yield* play.type(a, "x")
        yield* play.blur(a)
        yield* play.expect(a).toHaveAttribute("aria-invalid", false)
        yield* play.expect(output).toHaveText("undefined true false")
      }))

    it.effect("without a save, stays dirty after a submit", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, { initial: { a: "one", b: "two" } })
        yield* play.type(a, "three")
        yield* play.click(save)
        assert.lengthOf(play.root.emitted, 1)
        yield* play.expect(output).toHaveText("true true true")
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("one")
      }))

    it.effect("resets to the initial values", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(PairPage, { initial: { a: "one", b: "two" } })
        yield* play.type(a, "x")
        yield* play.click(save)
        yield* play.expect(a).toHaveAttribute("aria-invalid", "true")
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("one")
        yield* play.expect(a).toHaveAttribute("aria-invalid", false)
        yield* play.expect(output).toHaveText("undefined false false")
      }))

    it.effect("clears back to the schema's defaults", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(TodoPage, {})
        yield* play.type(title, "x")
        yield* play.click(save)
        yield* play.expect(title).toHaveAttribute("aria-invalid", "true")
        yield* play.expect(summary).toHaveText(tooShort)
        yield* play.click(clear)
        yield* play.expect(title).toHaveValue("")
        yield* play.expect(priority).toHaveValue("Medium")
        yield* play.expect(title).toHaveAttribute("aria-invalid", false)
        yield* play.expect(error).toHaveText("")
        yield* play.expect(summary).toHaveText("")
        yield* play.expect(output).toHaveText("false false")
      }))

    it.effect("a reset after clear stays on the defaults", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(TodoPage, {})
        yield* play.click(clear)
        yield* play.type(title, "typed")
        yield* play.type(priority, "Low")
        yield* play.click(reset)
        yield* play.expect(title).toHaveValue("")
        yield* play.expect(priority).toHaveValue("Medium")
      }))

    it.effect("starts over with a new key, not with a new initial", () =>
      Effect.gen(function*() {
        const Message = UiSchema.TaggedEnum({ ClickedInitial: {}, ClickedKey: {}, Sent: {} })
        const Page = Html.component({
          name: "Page",
          model: Schema.Struct({ key: Schema.Number, initial: Schema.String }),
          message: Message
        }).make({
          init: () => ({ key: 0, initial: "one" }),
          update: {
            ClickedInitial: ($) => $.evolve({ initial: "two" }),
            ClickedKey: ($) => $.evolve({ key: $.model.key + 1 }),
            Sent: ($) => $.model
          },
          view: (h, model) =>
            h.div(
              h.button.on("click", Message.ClickedInitial()).children("Initial"),
              h.button.on("click", Message.ClickedKey()).children("Key"),
              PairForm.Form(h, {
                key: String(model.key),
                props: { initial: { a: model.initial } },
                onEmit: { Submitted: () => Message.Sent() },
                view: ({ field, root }) => root(h.form).children(field("a").input(h.input.attr("aria-label", "a")))
              })
            )
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.type(a, "typed")
        yield* play.click(button("Initial"))
        yield* play.expect(a).toHaveValue("typed")
        yield* play.click(button("Key"))
        yield* play.expect(a).toHaveValue("two")
      }))
  })

  let calls: Array<string> = []
  let answer = Deferred.makeUnsafe<number, OmegaForm.Rejected>()
  const settle = (respond: (pending: typeof answer) => Effect.Effect<boolean>) =>
    Effect.suspend(() => {
      const pending = answer
      answer = Deferred.makeUnsafe()
      return respond(pending)
    })
  const accept = (id: number) => settle(Deferred.succeed(id))
  const refuse = (path: string, message: string) =>
    settle(Deferred.fail(new OmegaForm.Rejected({ errors: [{ path, message }] })))

  class SavePair extends Command.Service<SavePair>()("SavePair", {
    args: { pair: Schema.toType(Pair) },
    success: Schema.Number,
    error: OmegaForm.Rejected
  }) {
    static readonly layer = Layer.fresh(this.toLayer(({ pair }) =>
      Effect.suspend(() => {
        calls.push(pair.a)
        return Deferred.await(answer)
      })
    ))
  }

  const SavedForm = form.make("SavedForm", Pair, { save: (pair) => SavePair.make({ pair }) })
  const SavedPage = Html.component(quiet).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      SavedForm.Form(h, {
        props: { initial: { a: "first", b: "ok" } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ clear, field, isDirty, reset, root, saving, submit }) => {
          const first = field("a")
          return root(h.form).children(
            first.input(h.input.attr("aria-label", "a")),
            h.p.attr("data-testid", "error").children(first.errors.join(" ")),
            field("b").input(h.input.attr("aria-label", "b")),
            h.output(String(saving)),
            h.span.attr("data-testid", "dirty").children(String(isDirty)),
            clear(h.button).children("Clear"),
            reset(h.button).children("Reset"),
            submit(h.button).children("Save")
          )
        }
      })
  })

  layer(Layer.mergeAll(TestHost.layer(), SavePair.layer), { buildPerTest: true })("a Form that saves", (it) => {
    const open = Effect.suspend(() => {
      calls = []
      answer = Deferred.makeUnsafe()
      return HtmlPlay.make(SavedPage, {})
    })

    it.effect("does not send twice while it is saving", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.click(save)
        yield* play.click(save)
        assert.deepStrictEqual(calls, ["first"])
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(output).toHaveText("true")
        yield* play.expect(a).toBeDisabled()
        yield* play.expect(b).toBeDisabled()
        yield* play.expect(save).toHaveAttribute("data-loading", "")
        yield* play.expect(save).toHaveAttribute("aria-disabled", "true")
        yield* play.expect(save).toHaveAttribute("disabled", false)

        yield* accept(7)
        yield* play.expect(output).toHaveText("false")
        yield* play.expect(a).toHaveAttribute("disabled", false)
        yield* play.expect(save).toHaveAttribute("data-loading", false)
        yield* play.expect(save).toHaveAttribute("aria-disabled", false)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: 7 })])
      }))

    it.effect("shows a server error until its field changes", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.click(save)
        yield* refuse("a", "taken")
        yield* play.expect(error).toHaveText("taken")
        yield* play.type(b, "other")
        yield* play.expect(error).toHaveText("taken")
        yield* play.type(a, "second")
        yield* play.expect(error).toHaveText("")
        yield* play.expect(a).toHaveAttribute("aria-invalid", false)
      }))

    it.effect("clears server errors while it saves, and shows the same one again", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.click(save)
        yield* refuse("a", "taken")
        yield* play.type(b, "x")
        yield* play.click(save)
        yield* play.expect(error).toHaveText("taken")

        yield* play.type(b, "ok")
        yield* play.click(save)
        yield* play.expect(output).toHaveText("true")
        yield* play.expect(error).toHaveText("")
        yield* refuse("a", "taken")
        yield* play.expect(error).toHaveText("taken")
      }))

    it.effect("saves one thing at a time, also across a reset", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.type(a, "second")
        yield* play.click(save)
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("first")
        yield* play.expect(output).toHaveText("true")
        yield* play.click(save)
        assert.deepStrictEqual(calls, ["second"])
        yield* accept(8)
        yield* play.expect(output).toHaveText("false")
        yield* play.click(save)
        yield* refuse("a", "taken")
        yield* play.expect(error).toHaveText("taken")
        assert.deepStrictEqual(calls, ["second", "first"])
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: 8 })])
      }))

    it.effect("ignores a refusal that comes after a reset", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.type(a, "second")
        yield* play.click(save)
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("first")
        yield* refuse("a", "taken")
        yield* play.expect(output).toHaveText("false")
        yield* play.expect(error).toHaveText("")
      }))

    it.effect("clear while saving ignores the refusal", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.click(save)
        yield* play.click(clear)
        yield* play.expect(a).toHaveValue("")
        yield* refuse("a", "taken")
        yield* play.expect(output).toHaveText("false")
        yield* play.expect(error).toHaveText("")
        yield* play.expect(a).toHaveAttribute("aria-invalid", false)

        yield* play.type(a, "second")
        yield* play.type(b, "ok")
        yield* play.click(save)
        yield* play.click(clear)
        yield* accept(9)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: 9 })])
      }))

    const dirty = Locator.testId("dirty")

    it.effect("is clean after a save, and resets to what it saved", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.type(a, "second")
        yield* play.click(save)
        yield* play.expect(dirty).toHaveText("true")
        yield* accept(1)
        yield* play.expect(dirty).toHaveText("false")
        yield* play.expect(a).toHaveValue("second")
        yield* play.type(a, "third")
        yield* play.expect(dirty).toHaveText("true")
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("second")
        yield* play.expect(dirty).toHaveText("false")
      }))

    it.effect("stays dirty after a refusal, and starts from the last save", () =>
      Effect.gen(function*() {
        const play = yield* open
        yield* play.type(a, "second")
        yield* play.click(save)
        yield* accept(1)
        yield* play.type(a, "third")
        yield* play.click(save)
        yield* refuse("a", "taken")
        yield* play.expect(dirty).toHaveText("true")
        yield* play.click(reset)
        yield* play.expect(a).toHaveValue("second")
      }))

    it.effect("keeps its start after a save that people left with reset or clear", () =>
      Effect.gen(function*() {
        const leaves = [[reset, "first"], [clear, ""]] as const
        for (const [leave, start] of leaves) {
          const play = yield* open
          yield* play.type(a, "second")
          yield* play.click(save)
          yield* play.click(leave)
          yield* accept(1)
          yield* play.expect(dirty).toHaveText("false")
          yield* play.type(a, "third")
          yield* play.click(reset)
          yield* play.expect(a).toHaveValue(start)
        }
      }))
  })
}
