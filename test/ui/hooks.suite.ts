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
  const Text = Schema.String.check(Schema.isMinLength(2))
  const Color = Schema.Literals(["red", "green"])
  const All = Schema.Struct({
    text: Text,
    terms: Schema.Boolean.check(Schema.makeFilter((ticked) => ticked || "Accept the terms")),
    color: Color,
    colors: Schema.Array(Color),
    born: Schema.String,
    at: Schema.String,
    count: Schema.Number
  })

  const Message = UiSchema.TaggedEnum({ Sent: {} })
  const page = { name: "Page", model: Schema.Null, message: Message } as const
  const { Errors, Form, Input, Status } = OmegaForm.init().make("AllForm", All)

  type Draw = (h: Html.H<typeof Message.Type>) => ReturnType<typeof Input<typeof Message.Type, "text">>

  const pageOf = (draw: Draw) =>
    Html.component(page).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        Form(h, {
          props: { initial: { colors: ["red", "green"] } },
          view: ({ root, submit }) =>
            root(h.form).children(draw(h), Errors(h), Status(h), submit(h.button).children("Save"))
        })
    })

  const max = (length: number) => Schema.String.check(Schema.isMaxLength(length))
  const Short = OmegaForm.init().make("ShortForm", Schema.Struct({
    five: max(5),
    between: Schema.String.check(Schema.isBetweenLength(2, 5)),
    nineteen: max(19),
    twenty: max(20),
    long: max(255),
    free: Schema.String
  }))

  type DrawShort = (h: Html.H<typeof Message.Type>) => ReturnType<typeof Short.Input<typeof Message.Type, "five">>

  const shortPage = (draw: DrawShort) =>
    Html.component(page).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => Short.Form(h, { view: ({ root }) => root(h.form).children(draw(h)) })
    })

  class Refuse extends Command.Service<Refuse>()("Refuse", { success: Schema.Void, error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() =>
      Effect.fail(new OmegaForm.Rejected({ errors: [{ path: "", message: "Try later" }] }))
    )
  }

  const mark = (value: string) => Locator.attr("data-omega-form", value)
  const save = HtmlLocator.role("button", { name: "Save" })

  layer(Layer.mergeAll(TestHost.layer(), Refuse.layer), { buildPerTest: true })("the marks", (it) => {
    const mount = (draw: Draw) => HtmlPlay.make(pageOf(draw), {})

    const expectMarks = (
      play: Effect.Success<ReturnType<typeof mount>>,
      counts: Readonly<Record<string, number>>
    ) =>
      Effect.forEach(Object.entries(counts), ([value, count]) => play.expect(mark(value)).toHaveCount(count), {
        discard: true
      })

    it.effect("marks the submit button, the summary and the status", () =>
      Effect.gen(function*() {
        const play = yield* mount((h) => Input(h, "text"))
        yield* expectMarks(play, { submit: 1, summary: 1, status: 1, errors: 0 })
        yield* play.click(save)
        yield* expectMarks(play, { errors: 1, "errors-title": 1, "errors-list": 1, "errors-link": 1, "errors-message": 0 })
      }))

    it.effect("marks a general error", () =>
      Effect.gen(function*() {
        const Refused = OmegaForm.init().make("RefusedForm", Schema.Struct({ a: Schema.String }), {
          save: () => Refuse.make()
        })
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Refused.Form(h, {
              view: ({ root, submit }) => root(h.form).children(Refused.Errors(h), submit(h.button).children("Save"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(mark("errors-message")).toHaveText("Try later")
      }))

    it.effect("marks the parts of a field", () =>
      Effect.gen(function*() {
        const texts = { hint: "Before", tip: "Advice" }
        const text = yield* mount((h) => Input(h, "text", texts))
        yield* text.click(save)
        yield* expectMarks(text, { field: 1, label: 1, hint: 1, input: 1, checkbox: 0, error: 1, tip: 1 })
        const terms = yield* mount((h) => Input(h, "terms", { ...texts, kind: "boolean" }))
        yield* terms.click(save)
        yield* expectMarks(terms, { field: 1, label: 1, hint: 1, input: 0, checkbox: 1, check: 1, error: 1, tip: 1 })
      }))

    it.effect("marks the control of each kind", () =>
      Effect.gen(function*() {
        const kinds: ReadonlyArray<readonly [Draw, Readonly<Record<string, number>>]> = [
          [(h) => Input(h, "text"), { input: 1 }],
          [(h) => Input(h, "text", { kind: "textarea" }), { input: 1 }],
          [(h) => Input(h, "text", { kind: "color" }), { input: 1 }],
          [(h) => Input(h, "color", { kind: "select" }), { input: 1, clearable: 1 }],
          [(h) => Input(h, "colors", { kind: "multiple" }), { input: 1, arrow: 1 }],
          [(h) => Input(h, "color", { kind: "autocomplete" }), { input: 1, chips: 0 }],
          [(h) => Input(h, "colors", { kind: "autocompletemultiple" }), { input: 1, chips: 1, chip: 2, "chip-remove": 2 }],
          [(h) => Input(h, "at", { kind: "time" }), { input: 1, time: 1 }],
          [(h) => Input(h, "count"), { input: 1, number: 1, step: 2 }],
          [(h) => Input(h, "born", { kind: "date" }), { input: 3, date: 1, "date-part": 3, "date-label": 3 }],
          [(h) => Input(h, "color", { kind: "radio" }), { input: 0, choices: 1, choice: 2, check: 2 }],
          [(h) => Input(h, "colors", { kind: "checkboxes" }), { input: 0, choices: 1, choice: 2, check: 2 }],
          [(h) => Input(h, "count", { kind: "range" }), { input: 0, range: 1, slider: 1, "range-value": 1 }]
        ]
        for (const [draw, counts] of kinds) yield* expectMarks(yield* mount(draw), counts)
      }))

    it.effect("gives a short field its size", () =>
      Effect.gen(function*() {
        const cases: ReadonlyArray<readonly [DrawShort, string | false]> = [
          [(h) => Short.Input(h, "five"), "5"],
          [(h) => Short.Input(h, "between"), "5"],
          [(h) => Short.Input(h, "nineteen"), "19"],
          [(h) => Short.Input(h, "twenty"), false],
          [(h) => Short.Input(h, "long"), false],
          [(h) => Short.Input(h, "free"), false],
          [(h) => Short.Input(h, "five", { attrs: { size: "12" } }), "12"],
          [(h) => Short.Input(h, "five", { kind: "textarea" }), false],
          [(h) => Short.Input(h, "five", { kind: "color" }), false]
        ]
        for (const [draw, size] of cases) {
          const play = yield* HtmlPlay.make(shortPage(draw), {})
          yield* play.expect(mark("input")).toHaveAttributes({ size, maxlength: false })
        }
      }))

    it.effect("a class in attrs leaves the mark", () =>
      Effect.gen(function*() {
        const play = yield* mount((h) => Input(h, "text", { attrs: { class: "mine" } }))
        yield* play.expect(Locator.className("mine")).toHaveAttribute("data-omega-form", "input")
      }))

    it.effect("a custom wrapper, summary or renderer isn't marked", () =>
      Effect.gen(function*() {
        const Own = OmegaForm.init({
          wrapper: (h, f, control) => h.section(h.label.attr("for", f.id).children(f.label), control),
          errors: (h, { title }) => h.p(title),
          inputs: { plain: OmegaForm.renderer<string>((h, f) => f.wrap(f.control(h.input))) }
        }).make("OwnForm", Schema.Struct({ text: Text }))
        const Page = Html.component(page).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Own.Form(h, {
              view: ({ root }) =>
                root(h.form).children(
                  Own.Input(h, "text", { kind: "plain" }),
                  Own.Errors(h),
                  h.button.attr("type", "submit").children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.submit(Locator.tag("form"))
        yield* play.expect(Locator.text("The form includes errors")).toExist()
        const form = play.root.query(Locator.tag("form"))
        const marks = form === undefined
          ? []
          : Locator.elements(form).flatMap(({ attrs }) => attrs?.["data-omega-form"] ?? [])
        assert.deepStrictEqual(marks, ["summary"])
      }))
  })
}
