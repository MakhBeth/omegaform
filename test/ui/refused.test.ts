import { layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()
const settle = (respond: (pending: typeof answer) => Effect.Effect<boolean>) =>
  Effect.suspend(() => {
    const pending = answer
    answer = Deferred.makeUnsafe()
    return respond(pending)
  })
const accept = settle((pending) => Deferred.succeed(pending, undefined))
const refuse = (path: string) =>
  settle(Deferred.fail(new OmegaForm.Rejected({ errors: [{ path, message: "Out of date" }] })))

class SavePair extends Command.Service<SavePair>()("SavePair", { error: OmegaForm.Rejected }) {
  static readonly layer = Layer.fresh(this.toLayer(() => Effect.suspend(() => Deferred.await(answer))))
}

const Pair = Schema.Struct({ a: Schema.NonEmptyString, b: Schema.NonEmptyString })
const PairForm = OmegaForm.init().make("PairForm", Pair, { save: () => SavePair.make() })
const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    PairForm.Form(h, {
      props: { initial: { a: "one", b: "two" } },
      view: ({ isDirty, isRefused, reset, root, saving, submit }) =>
        root(h.form).children(
          PairForm.Input(h, "a"),
          PairForm.Input(h, "b"),
          PairForm.Errors(h),
          h.output([isDirty && "dirty", saving && "saving", isRefused && "refused"].filter(Boolean).join(" ")),
          reset(h.button).children("Reset"),
          submit(h.button).children("Save")
        )
    })
})

const [a, b] = [HtmlLocator.role("textbox", { name: "A" }), HtmlLocator.role("textbox", { name: "B" })] as const
const save = HtmlLocator.role("button", { name: "Save" })
const output = Locator.tag("output")
const summary = Locator.attr("data-omega-form", "summary")

layer(Layer.merge(TestHost.layer(), SavePair.layer), { buildPerTest: true })("isRefused", (it) => {
  const open = Effect.suspend(() => {
    answer = Deferred.makeUnsafe()
    return HtmlPlay.make(Page, {})
  })

  it.effect("is false after a save, as isDirty and saving are", () =>
    Effect.gen(function*() {
      const play = yield* open
      yield* play.expect(output).toHaveText("")
      yield* play.type(a, "new")
      yield* play.click(save)
      yield* play.expect(output).toHaveText("dirty saving")
      yield* accept
      yield* play.expect(output).toHaveText("")
    }))

  it.effect("is true once an unedited form is refused, until it saves again", () =>
    Effect.gen(function*() {
      const play = yield* open
      yield* play.click(save)
      yield* refuse("")
      yield* play.expect(output).toHaveText("refused")
      yield* play.expect(summary).toHaveText(/Out of date/)
      yield* play.click(save)
      yield* play.expect(output).toHaveText("saving")
      yield* accept
      yield* play.expect(output).toHaveText("")
    }))

  it.effect("ends when people change what the error is about, or reset", () =>
    Effect.gen(function*() {
      const play = yield* open
      yield* play.click(save)
      yield* refuse("a")
      yield* play.type(b, "other")
      yield* play.expect(output).toHaveText("dirty refused")
      yield* play.type(a, "new")
      yield* play.expect(output).toHaveText("dirty")
      yield* play.click(save)
      yield* refuse("")
      yield* play.expect(output).toHaveText("dirty refused")
      yield* play.click(HtmlLocator.role("button", { name: "Reset" }))
      yield* play.expect(output).toHaveText("")
    }))
})
