import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.init()

const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const page = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

const Amounts = Schema.Struct({ amount: Schema.Finite })
const AmountForm = form.make("AmountForm", Amounts)

const amount = Locator.attr("name", "amount")
const save = HtmlLocator.role("button", { name: "Save" })
const reset = HtmlLocator.role("button", { name: "Reset" })

const pageOf = (form: typeof AmountForm, initial?: { readonly amount: number }) =>
  Html.component(page).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      form.Form(h, {
        props: initial === undefined ? {} : { initial },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ reset, root, submit }) =>
          root(h.form).children(
            form.Input(h, "amount"),
            submit(h.button).children("Save"),
            reset(h.button).children("Reset")
          )
      })
  })

layer(TestHost.layer(), { buildPerTest: true })("the number input", (it) => {
  it.effect("draws a text input with the keyboard of its numbers", () =>
    Effect.gen(function*() {
      const Kinds = form.make(
        "KindsForm",
        Schema.Struct({
          count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
          price: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
          balance: Schema.Finite,
          rate: Schema.Finite.check(Schema.isGreaterThan(-1)),
          cold: Schema.Int.check(Schema.isGreaterThanOrEqualTo(-10)),
          chosen: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
        })
      )
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          Kinds.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(
                Kinds.Input(h, "count"),
                Kinds.Input(h, "price"),
                Kinds.Input(h, "balance"),
                Kinds.Input(h, "rate"),
                Kinds.Input(h, "cold"),
                Kinds.Input(h, "chosen", { attrs: { inputmode: "text" } })
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const expected = { count: "numeric", price: "decimal", balance: false, rate: false, cold: false, chosen: "text" } as const
      for (const [name, inputmode] of Object.entries(expected)) {
        yield* play.expect(Locator.attr("name", name)).toHaveAttributes({ type: "text", role: false, inputmode })
      }
    }))

  for (const text of ["1,50", "1.50"]) {
    it.effect(`takes ${text} and keeps the text`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(AmountForm), {})
        yield* play.focus(amount)
        yield* play.type(amount, text)
        yield* play.blur(amount)
        yield* play.expect(amount).toHaveValue(text)
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { amount: 1.5 } })])
      }))
  }

  for (const text of ["-", "1,", "1.234,5"]) {
    it.effect(`keeps ${text} through a failed submit`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(AmountForm), {})
        yield* play.type(amount, text)
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(amount).toHaveValue(text)
        yield* play.expect(Locator.text("Enter a number")).toExist()
      }))
  }

  for (const [title, text] of [["no text", ""], ["only spaces", "   "]] as const) {
    it.effect(`empties with ${title}`, () =>
      Effect.gen(function*() {
        const Nullable = form.make("AmountForm", Schema.Struct({ amount: Schema.NullOr(Schema.Finite) }))
        const Page = Html.component(page).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            Nullable.Form(h, {
              props: { initial: { amount: 5 } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root, submit }) =>
                root(h.form).children(Nullable.Input(h, "amount"), submit(h.button).children("Save"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.type(amount, text)
        yield* play.expect(amount).toHaveValue("")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { amount: null } })])
      }))
  }

  it.effect("a reset takes the text away", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(AmountForm, { amount: 1.5 }), {})
      for (const text of ["-", "7"]) {
        yield* play.type(amount, text)
        yield* play.expect(amount).toHaveValue(text)
        yield* play.click(reset)
        yield* play.expect(amount).toHaveValue("1.5")
      }
    }))

  it.effect("writes the separator of the translation", () =>
    Effect.gen(function*() {
      const Comma = OmegaForm.init({ trans: { "form.decimal_separator": "," } }).make("AmountForm", Amounts)
      const play = yield* HtmlPlay.make(pageOf(Comma, { amount: 1.5 }), {})
      yield* play.expect(amount).toHaveValue("1,5")
    }))

  for (const value of ["abc", Infinity, NaN]) {
    it.effect(`draws ${String(value)} as empty`, () =>
      Effect.gen(function*() {
        // SAFETY: data from outside the form may not match its type, which is what is checked here.
        const initial = { amount: value as never }
        const play = yield* HtmlPlay.make(pageOf(AmountForm, initial), {})
        yield* play.expect(amount).toHaveValue("")
      }))
  }

  it.effect("hands unfinished text to a custom renderer", () =>
    Effect.gen(function*() {
      const sign = OmegaForm.renderer<number>((h, f) =>
        f.wrap(
          h.button
            .attrs({ type: "button" })
            .on("click", f.pendingNumber("-"))
            .children(`${String(f.value)} ${String(f.pendingText)}`)
        )
      )
      const Signed = OmegaForm.init({ inputs: { sign } }).make("SignForm", Amounts)
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          Signed.Form(h, {
            props: { initial: { amount: 3 } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) => root(h.form).children(Signed.Input(h, "amount", { kind: "sign" }))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(HtmlLocator.role("button", { name: "3 undefined" }))
      yield* play.expect(HtmlLocator.role("button", { name: "undefined -" })).toExist()
    }))
})
