import { assert, layer } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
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

  const Quantities = Schema.Struct({
    quantity: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))
  })
  const QuantityForm = form.make("QuantityForm", Quantities)

  class SaveForever extends Command.Service<SaveForever>()("SaveForever", {
    args: {},
    success: Schema.Number,
    error: OmegaForm.Rejected
  }) {
    static readonly layer = this.toLayer(() => Effect.never)
  }
  const SavingForm = form.make("SavingForm", Quantities, { save: () => SaveForever.make() })
  const SavingPage = Html.component(page).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      SavingForm.Form(h, {
        props: { initial: { quantity: 5 } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(SavingForm.Input(h, "quantity"), submit(h.button).children("Save"))
      })
  })

  const quantity = Locator.attr("name", "quantity")
  const increase = HtmlLocator.role("button", { name: "Increase Quantity" })
  const decrease = HtmlLocator.role("button", { name: "Decrease Quantity" })
  const status = HtmlLocator.role("status")

  const counterOf = (
    form: typeof QuantityForm,
    initial?: number,
    options: {
      readonly min?: number
      readonly max?: number
      readonly step?: number
      readonly validateOnBlur?: boolean
      readonly attrs?: { readonly readonly?: ""; readonly disabled?: "" }
    } = {}
  ) =>
    Html.component(page).make({
      init: () => null,
      update: ($, message) => $.emit(message),
      view: (h) =>
        form.Form(h, {
          props: initial === undefined ? {} : { initial: { quantity: initial } },
          onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
          view: ({ reset, root, submit }) =>
            root(h.form).children(
              form.Input(h, "quantity", options),
              submit(h.button).children("Save"),
              reset(h.button).children("Reset")
            )
        })
    })

  layer(TestHost.layer(), { buildPerTest: true })("stepping a number", (it) => {
    it.effect("steps with the keys", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        const steps = [
          ["ArrowUp", "6"],
          ["ArrowDown", "5"],
          ["PageUp", "15"],
          ["PageUp", "20"],
          ["PageDown", "10"],
          ["Home", "1"],
          ["End", "20"]
        ] as const
        for (const [key, value] of steps) {
          yield* play.keydown(quantity, key)
          yield* play.expect(quantity).toHaveValue(value)
        }
      }))

    it.effect("follows the options", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 4, { min: 3, max: 8, step: 2 }), {})
        for (const [key, value] of [["ArrowUp", "6"], ["PageUp", "8"], ["Home", "3"]] as const) {
          yield* play.keydown(quantity, key)
          yield* play.expect(quantity).toHaveValue(value)
        }
      }))

    it.effect("leaves Home and End to the caret without limits", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(pageOf(AmountForm, { amount: 5 }), {})
        for (const key of ["Home", "End"]) {
          yield* play.keydown(amount, key)
          yield* play.expectIgnored()
          yield* play.expect(amount).toHaveValue("5")
        }
      }))

    it.effect("leaves keys with a modifier alone", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        for (const modifier of ["shift", "ctrl", "alt", "meta"]) {
          for (const key of ["ArrowUp", "Home"]) {
            yield* play.keydown(quantity, key, { [modifier]: true })
            yield* play.expectIgnored()
            yield* play.expect(quantity).toHaveValue("5")
          }
        }
      }))

    it.effect("buttons step, say it and stay out of the tab order", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        for (const button of [increase, decrease]) {
          yield* play.expect(button).toHaveAttributes({ "data-omega-form": "step" })
          yield* play.expect(button).toHaveAttributes({ type: "button", tabindex: "-1" })
        }
        yield* play.expect(status).toHaveText("")
        yield* play.click(increase)
        yield* play.expect(quantity).toHaveValue("6")
        yield* play.expect(status).toHaveText("6")
        yield* play.type(quantity, "7")
        yield* play.expect(status).toHaveText("")
        yield* play.click(decrease)
        yield* play.expect(status).toHaveText("6")
        yield* play.keydown(quantity, "ArrowUp")
        yield* play.expect(quantity).toHaveValue("7")
        yield* play.expect(status).toHaveText("")
      }))

    it.effect("says nothing the input no longer shows", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        yield* play.click(increase)
        yield* play.expect(status).toHaveText("6")
        yield* play.click(reset)
        yield* play.expect(status).toHaveText("")
        yield* play.click(increase)
        yield* play.expect(status).toHaveText("6")
      }))

    it.effect("says nothing new at a limit", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 19), {})
        yield* play.click(increase)
        yield* play.click(increase)
        yield* play.expect(quantity).toHaveValue("20")
        yield* play.expect(status).toHaveText("20")
      }))

    it.effect("the buttons speak the language of the page", () =>
      Effect.gen(function*() {
        const Italian = OmegaForm.init({ trans: { "form.increase": ({ label }) => `Aumenta ${label}` } })
          .make("QuantityForm", Quantities)
        const play = yield* HtmlPlay.make(counterOf(Italian, 5), {})
        yield* play.expect(HtmlLocator.role("button", { name: "Aumenta Quantity" })).toExist()
      }))

    it.effect("leaves unfinished text alone", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        yield* play.type(quantity, "-")
        for (const key of ["ArrowUp", "PageDown", "Home", "End"]) {
          yield* play.keydown(quantity, key)
          yield* play.expectIgnored()
          yield* play.expect(quantity).toHaveValue("-")
        }
        yield* play.click(increase)
        yield* play.expect(quantity).toHaveValue("-")
        yield* play.expect(status).toHaveText("")
      }))

    for (const attribute of ["readonly", "disabled"] as const) {
      it.effect(`a field with ${attribute} doesn't step`, () =>
        Effect.gen(function*() {
          const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5, { attrs: { [attribute]: "" } }), {})
          yield* play.expect(increase).toBeDisabled()
          yield* play.expect(decrease).toBeDisabled()
          yield* play.keydown(quantity, "ArrowUp")
          yield* play.expectIgnored()
          yield* play.expect(quantity).toHaveValue("5")
        }))
    }

    it.effect("a step rechecks an error on show", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 25), {})
        yield* play.click(save)
        yield* play.expect(quantity).toHaveAttribute("aria-invalid", "true")
        yield* play.click(decrease)
        yield* play.expect(quantity).toHaveValue("20")
        yield* play.expect(quantity).toHaveAttribute("aria-invalid", false)
      }))

    it.effect("leaving a button validates a field that asks for it", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5, { validateOnBlur: true }), {})
        yield* play.type(quantity, "25")
        yield* play.focus(increase)
        yield* play.blur(increase)
        yield* play.expect(quantity).toHaveAttribute("aria-invalid", "true")
      }))
  })

  layer(Layer.mergeAll(TestHost.layer(), SaveForever.layer), { buildPerTest: true })("stepping while it saves", (it) => {
    it.effect("doesn't step while the form saves", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(SavingPage, {})
        yield* play.click(save)
        yield* play.expect(increase).toBeDisabled()
        yield* play.expect(decrease).toBeDisabled()
        yield* play.keydown(quantity, "ArrowUp")
        yield* play.expectIgnored()
        yield* play.expect(quantity).toHaveValue("5")
      }))
  })

  const sliderOf = (
    form: typeof AmountForm,
    initial?: { readonly amount: number },
    options: { readonly step?: number; readonly attrs?: { readonly readonly: "" } } = {}
  ) =>
    Html.component(page).make({
      init: () => null,
      update: ($, message) => $.emit(message),
      view: (h) =>
        form.Form(h, {
          props: initial === undefined ? {} : { initial },
          onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
          view: ({ root, submit }) =>
            root(h.form).children(
              form.Input(h, "amount", { kind: "range", ...options }),
              submit(h.button).children("Save")
            )
        })
    })

  const shownValue = Locator.attr("aria-hidden", "true")

  layer(TestHost.layer(), { buildPerTest: true })("the range input", (it) => {
    it.effect("draws a slider with its limits and value", () =>
      Effect.gen(function*() {
        const Page = Html.component(page).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            QuantityForm.Form(h, {
              props: { initial: { quantity: 5 } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root }) => root(h.form).children(QuantityForm.Input(h, "quantity", { kind: "range" }))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(quantity).toHaveAttributes({
          type: "range",
          min: "1",
          max: "20",
          step: "1",
          "aria-required": false
        })
        yield* play.expect(quantity).toHaveValue("5")
        yield* play.expect(shownValue).toHaveText("5")
      }))

    it.effect("writes its value with the separator of the translation", () =>
      Effect.gen(function*() {
        const Comma = OmegaForm.init({ trans: { "form.decimal_separator": "," } }).make("AmountForm", Amounts)
        const play = yield* HtmlPlay.make(sliderOf(Comma, { amount: 1.5 }, { step: 0.5 }), {})
        yield* play.expect(amount).toHaveAttributes({ min: false, max: false })
        yield* play.expect(amount).toHaveValue("1.5")
        yield* play.expect(shownValue).toHaveText("1,5")
      }))

    for (const value of [undefined, "abc", Infinity]) {
      it.effect(`draws ${String(value)} as an empty slider`, () =>
        Effect.gen(function*() {
          // SAFETY: data from outside the form may not match its type, which is what is checked here.
          const initial = value === undefined ? undefined : { amount: value as never }
          const play = yield* HtmlPlay.make(sliderOf(AmountForm, initial), {})
          yield* play.expect(amount).toHaveValue("")
          yield* play.expect(shownValue).toHaveText("")
        }))
    }

    it.effect("a readonly field draws a disabled slider and keeps its value", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(sliderOf(AmountForm, { amount: 5 }, { attrs: { readonly: "" } }), {})
        yield* play.expect(amount).toBeDisabled()
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { amount: 5 } })])
      }))

    it.effect("leaving a slider validates a field that asks for it", () =>
      Effect.gen(function*() {
        const Page = Html.component(page).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            QuantityForm.Form(h, {
              props: { initial: { quantity: 5 } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root }) =>
                root(h.form).children(
                  QuantityForm.Input(h, "quantity", { kind: "range", max: 30, validateOnBlur: true })
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.focus(quantity)
        yield* play.type(quantity, "25")
        yield* play.expect(quantity).toHaveAttribute("aria-invalid", false)
        yield* play.blur(quantity)
        yield* play.expect(quantity).toHaveAttribute("aria-invalid", "true")
      }))

    it.effect("a number field is never a slider by itself", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(counterOf(QuantityForm, 5), {})
        yield* play.expect(quantity).toHaveAttribute("type", "text")
      }))
  })
}
