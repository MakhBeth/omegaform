import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Price = Schema.Struct({ market: Schema.String, amount: Schema.NonEmptyString, revision: Schema.Finite })
type Price = typeof Price.Type
const Prices = Schema.Record(Schema.String, Price)

let sent: Array<Price> = []
let pending = Deferred.makeUnsafe<typeof Prices.Type, OmegaForm.Rejected>()

class SavePrice extends Command.Service<SavePrice>()("SavePrice", {
  args: { price: Price },
  success: Prices,
  error: OmegaForm.Rejected
}) {
  static readonly layer = Layer.fresh(this.toLayer(({ price }) =>
    Effect.suspend(() => {
      sent.push(price)
      return Deferred.await(pending)
    })
  ))
}

const save = (price: Price) => SavePrice.make({ price })
const form = OmegaForm.init()
const Reading = form.make("PriceForm", Price, { save, followInitial: (prices, { market }) => prices[market] })
const Merging = form.make("PriceForm", Price, {
  save,
  followInitial: (prices, { market }) => prices[market],
  mergeEdits: ({ current, initial, sent }) => ({
    ...initial,
    amount: current.amount === sent.amount ? initial.amount : current.amount
  })
})
const Following = form.make("PriceForm", Price, { save, followInitial: true })

const german = (amount: string, revision: number): Price => ({ market: "de", amount, revision })

const Message = UiSchema.TaggedEnum({ Loaded: { amount: Schema.String, revision: Schema.Finite } })

/** `Load` gives the page a new `initial`. `Write` and `Undo` write in the form also while it saves. */
const pageOf = (made: typeof Reading) => {
  const Write = Html.component({
    name: "Write",
    model: Schema.Null,
    message: UiSchema.TaggedEnum({ Clicked: { text: Schema.String } })
  }).make({
    init: () => null,
    update: ($, { text }) => $.send(made.Form, made.write("amount", text)),
    view: (h) =>
      h.div(
        h.button.on("click", { _tag: "Clicked", text: "written" }).children("Write"),
        h.button.on("click", { _tag: "Clicked", text: "20.00" }).children("Undo")
      )
  })
  return Html.component({ name: "Page", model: Price, message: Message }).make({
    init: () => german("19.95", 1),
    update: (_, { amount, revision }) => german(amount, revision),
    view: (h, initial) =>
      h.div(
        h.button.on("click", Message.Loaded({ amount: "20", revision: 2 })).children("Load"),
        made.Form(h, {
          props: { initial: { ...initial } },
          view: ({ clear, isDirty, reset, root, saving, submit, values }) =>
            root(h.form).children(
              made.Input(h, "amount"),
              made.Errors(h),
              h.output([JSON.stringify(values.revision), isDirty && "dirty", saving && "saving"].filter(Boolean).join(" ")),
              Write(h, {}),
              reset(h.button).children("Reset"),
              clear(h.button).children("Clear"),
              submit(h.button).children("Save")
            )
        })
      )
  })
}

const amount = HtmlLocator.role("textbox", { name: "Amount" })
const button = (name: string) => HtmlLocator.role("button", { name })
const output = Locator.tag("output")

const open = (made = Reading) =>
  Effect.suspend(() => {
    sent = []
    pending = Deferred.makeUnsafe()
    return HtmlPlay.make(pageOf(made), {})
  })

const accept = (price: Price) =>
  Effect.suspend(() =>
    Deferred.succeed(pending, { at: { market: "at", amount: "1", revision: 9 }, [price.market]: price })
  )

layer(Layer.mergeAll(TestHost.layer(), SavePrice.layer), { buildPerTest: true })("the answer of a save", (it) => {
  it.effect("is shown when only the format changed, and initial stays the same", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "19.9500")
      yield* play.click(button("Save"))
      yield* accept(german("19.95", 1))
      yield* play.expect(amount).toHaveValue("19.95")
      yield* play.expect(output).toHaveText("1")
      assert.deepStrictEqual(sent, [german("19.9500", 1)])
    }))

  it.effect("isn't read with followInitial: true", () =>
    Effect.gen(function*() {
      const play = yield* open(Following)
      yield* play.type(amount, "19.9500")
      yield* play.click(button("Save"))
      yield* accept(german("19.95", 1))
      yield* play.expect(amount).toHaveValue("19.9500")
    }))

  it.effect("is there before the page has read it, and an edit after it keeps the new revision", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* accept(german("20", 2))
      yield* play.expect(amount).toHaveValue("20")
      yield* play.expect(output).toHaveText("2")
      yield* play.type(amount, "21")
      yield* play.click(button("Load"))
      yield* play.expect(amount).toHaveValue("21")
      yield* play.expect(output).toHaveText("2 dirty")
      yield* play.click(button("Reset"))
      yield* play.expect(amount).toHaveValue("20")
    }))

  it.effect("stays the start of the form when the page reads the same", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* accept(german("20", 2))
      yield* play.click(button("Load"))
      yield* play.expect(amount).toHaveValue("20")
      yield* play.expect(output).toHaveText("2")
    }))

  it.effect("doesn't cover what is written while it saves", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "19.9500")
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* accept(german("19.95", 1))
      yield* play.expect(amount).toHaveValue("written")
      yield* play.expect(output).toHaveText("1 dirty")
    }))

  it.effect("isn't read when something was written while it saves", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* accept(german("20", 2))
      yield* play.expect(amount).toHaveValue("written")
      yield* play.expect(output).toHaveText("1 dirty")
      yield* play.click(button("Reset"))
      yield* play.expect(amount).toHaveValue("20.00")
    }))

  it.effect("is the new start with mergeEdits, under what was written while it saves", () =>
    Effect.gen(function*() {
      const play = yield* open(Merging)
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* accept(german("20", 2))
      yield* play.expect(amount).toHaveValue("written")
      yield* play.expect(output).toHaveText("2 dirty")

      pending = Deferred.makeUnsafe()
      yield* play.click(button("Save"))
      yield* accept(german("written", 3))
      yield* play.expect(output).toHaveText("3")
      assert.deepStrictEqual(sent, [german("20.00", 1), german("written", 2)])
    }))

  it.effect("is what a reset goes back to with mergeEdits", () =>
    Effect.gen(function*() {
      const play = yield* open(Merging)
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* accept(german("20", 2))
      yield* play.type(amount, "20")
      yield* play.expect(output).toHaveText("2")
      yield* play.type(amount, "21")
      yield* play.click(button("Reset"))
      yield* play.expect(amount).toHaveValue("20")
      yield* play.expect(output).toHaveText("2")
    }))

  it.effect("is shown with mergeEdits when nothing was written, or it was undone while it saves", () =>
    Effect.gen(function*() {
      for (const written of [[], ["Write", "Undo"]]) {
        const play = yield* open(Merging)
        yield* play.type(amount, "20.00")
        yield* play.click(button("Save"))
        for (const name of written) yield* play.click(button(name))
        yield* accept(german("20", 2))
        yield* play.expect(amount).toHaveValue("20")
        yield* play.expect(output).toHaveText("2")
      }
    }))

  it.effect("has no part in a refused save, with mergeEdits too", () =>
    Effect.gen(function*() {
      const play = yield* open(Merging)
      yield* play.type(amount, "20.00")
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* Deferred.fail(pending, new OmegaForm.Rejected({ errors: [{ path: "", message: "No" }] }))
      yield* play.expect(amount).toHaveValue("written")
      yield* play.expect(output).toHaveText("1 dirty")
    }))

  it.effect("stays when the page reads late what an earlier save made", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "20")
      yield* play.click(button("Save"))
      yield* accept(german("20", 2))
      pending = Deferred.makeUnsafe()
      yield* play.type(amount, "21")
      yield* play.click(button("Save"))
      yield* play.click(button("Load"))
      yield* accept(german("21", 3))
      yield* play.expect(amount).toHaveValue("21")
      yield* play.expect(output).toHaveText("3")
    }))

  it.effect("isn't read after a reset or a clear while it saves", () =>
    Effect.gen(function*() {
      const leaves = [["Reset", "19.95"], ["Clear", ""]] as const
      for (const [leave, start] of leaves) {
        const play = yield* open()
        yield* play.type(amount, "21")
        yield* play.click(button("Save"))
        yield* play.click(button(leave))
        yield* accept(german("21", 3))
        yield* play.expect(amount).toHaveValue(start)
      }
    }))

  it.effect("gives way to what somebody else saved meanwhile", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "21")
      yield* play.click(button("Save"))
      yield* play.click(button("Load"))
      yield* accept(german("21", 1))
      yield* play.expect(amount).toHaveValue("20")
      yield* play.expect(output).toHaveText("2")
    }))

  it.effect("takes the place of an initial from before the save", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "30.0")
      yield* play.click(button("Load"))
      yield* play.click(button("Save"))
      yield* accept(german("30", 3))
      yield* play.expect(amount).toHaveValue("30")
      yield* play.expect(output).toHaveText("3")
    }))

  it.effect("leaves a refused text alone", () =>
    Effect.gen(function*() {
      const play = yield* open()
      yield* play.type(amount, "19.9500")
      yield* play.click(button("Save"))
      yield* Deferred.fail(pending, new OmegaForm.Rejected({ errors: [{ path: "amount", message: "No" }] }))
      yield* play.expect(amount).toHaveValue("19.9500")
      yield* play.expect(output).toHaveText("1 dirty")
    }))
})
