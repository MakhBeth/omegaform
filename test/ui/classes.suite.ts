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
  const Color = Schema.Literals(["red", "green"])
  const All = Schema.Struct({
    text: Schema.String.check(Schema.isMinLength(2)),
    terms: Schema.Boolean.check(Schema.makeFilter((ticked) => ticked || "Accept the terms")),
    color: Color,
    colors: Schema.Array(Color),
    born: Schema.String,
    at: Schema.String,
    count: Schema.Number
  })

  const classes = {
    field: "c-field",
    label: "c-label",
    hint: "c-hint",
    error: "c-error",
    tip: "c-tip",
    input: "c-input",
    number: "c-number",
    "number-input": "c-number-input",
    step: "c-step",
    range: "c-range",
    slider: "c-slider",
    "range-value": "c-range-value",
    checkbox: "c-checkbox",
    check: "c-check",
    choices: "c-choices",
    choice: "c-choice",
    date: "c-date",
    "date-part": "c-date-part",
    "date-label": "c-date-label",
    time: "c-time",
    clearable: "c-clearable",
    clear: "c-clear",
    arrow: "c-arrow",
    chips: "c-chips",
    "chips-input": "c-chips-input",
    chip: "c-chip",
    "chip-remove": "c-chip-remove",
    positioner: "c-positioner",
    popup: "c-popup",
    option: "c-option",
    "option-check": "c-option-check",
    empty: "c-empty",
    row: "c-row",
    "row-title": "c-row-title",
    "row-remove": "c-row-remove",
    "row-add": "c-row-add",
    section: "c-section",
    "section-title": "c-section-title",
    "section-add": "c-section-add",
    "section-remove": "c-section-remove",
    "list-title": "c-list-title",
    submit: "c-submit",
    summary: "c-summary",
    errors: "c-errors",
    "errors-title": "c-errors-title",
    "errors-message": "c-errors-message",
    "errors-list": "c-errors-list",
    "errors-link": "c-errors-link",
    status: "c-status"
  } satisfies Required<OmegaForm.Classes>

  class Refuse extends Command.Service<Refuse>()("Refuse", { success: Schema.Void, error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() =>
      Effect.fail(new OmegaForm.Rejected({ errors: [{ path: "", message: "Try later" }] }))
    )
  }

  class Wait extends Command.Service<Wait>()("Wait", { success: Schema.Void, error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.never)
  }

  const Message = UiSchema.TaggedEnum({ Sent: {} })
  const page = { name: "Page", model: Schema.Null, message: Message } as const
  const still = { init: () => null, update: ($: { readonly model: null }) => $.model }
  const Styled = OmegaForm.init({ classes }).make("AllForm", All)
  const Plain = OmegaForm.init().make("AllForm", All)

  type Draw = (h: Html.H<typeof Message.Type>) => ReturnType<typeof Styled.Input<typeof Message.Type, "text">>

  const pageOf = (form: typeof Styled, draw: Draw) =>
    Html.component(page).make({
      ...still,
      view: (h) =>
        form.Form(h, {
          props: { initial: { colors: ["red", "green"], color: "red" } },
          view: ({ root, submit }) =>
            root(h.form).children(
              h.div.attr("id", "drawn").children(draw(h)),
              form.Errors(h),
              form.Status(h),
              submit(h.button).children("Save")
            )
        })
    })

  const mark = (value: string) => Locator.attr("data-omega-form", value)
  const save = HtmlLocator.role("button", { name: "Save" })
  const around = ["errors", "errors-link", "errors-list", "errors-title", "status", "submit", "summary"]

  layer(Layer.mergeAll(TestHost.layer(), Refuse.layer, Wait.layer), { buildPerTest: true })("classes", (it) => {
    const mount = (draw: Draw, form = Styled) => HtmlPlay.make(pageOf(form, draw), {})
    type Play = Effect.Success<ReturnType<typeof mount>>

    const classesIn = ({ root }: Pick<Play, "root">, within: Locator.Locator) => {
      const found = root.query(within)
      const all = found === undefined ? [] : Locator.elements(found).flatMap(({ attrs }) => attrs?.["class"] ?? [])
      return [...new Set(all)].sort()
    }
    const drawn = (play: Play) => classesIn(play, Locator.attr("id", "drawn"))
    const named = (...keys: ReadonlyArray<string>) => keys.map((key) => `c-${key}`).sort()

    it.effect("reach the parts of a field, the summary, the status and submit", () =>
      Effect.gen(function*() {
        const play = yield* mount((h) => Styled.Input(h, "text", { hint: "Before", tip: "Advice" }))
        yield* play.click(save)
        assert.deepStrictEqual(
          classesIn(play, Locator.tag("form")),
          named("field", "label", "hint", "input", "error", "tip", ...around)
        )
        for (const key of [...around, "field", "label", "hint", "input", "error", "tip"]) {
          yield* play.expect(mark(key).pipe(Locator.and(Locator.className(`c-${key}`)))).toExist()
        }
      }))

    it.effect("reach a general error", () =>
      Effect.gen(function*() {
        const Refused = OmegaForm.init({ classes }).make("RefusedForm", Schema.Struct({ a: Schema.String }), {
          save: () => Refuse.make()
        })
        const Page = Html.component(page).make({
          ...still,
          view: (h) =>
            Refused.Form(h, {
              view: ({ root, submit }) => root(h.form).children(Refused.Errors(h), submit(h.button).children("Save"))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(mark("errors-message")).toHaveAttribute("class", "c-errors-message")
      }))

    it.effect("reach every part of each kind", () =>
      Effect.gen(function*() {
        const kinds: ReadonlyArray<readonly [Draw, ReadonlyArray<string>]> = [
          [(h) => Styled.Input(h, "text"), ["input"]],
          [(h) => Styled.Input(h, "text", { kind: "textarea" }), ["input"]],
          [(h) => Styled.Input(h, "text", { kind: "color" }), ["input"]],
          [(h) => Styled.Input(h, "terms"), ["checkbox", "check"]],
          [(h) => Styled.Input(h, "color", { kind: "radio", required: false }), ["clearable", "choices", "choice", "check", "clear"]],
          [(h) => Styled.Input(h, "colors", { kind: "checkboxes" }), ["choices", "choice", "check"]],
          [(h) => Styled.Input(h, "color", { kind: "select" }), ["clearable", "input", "clear"]],
          [(h) => Styled.Input(h, "count"), ["number", "number-input", "step"]],
          [(h) => Styled.Input(h, "count", { kind: "range" }), ["range", "slider", "range-value"]],
          [(h) => Styled.Input(h, "born", { kind: "date" }), ["date", "date-part", "date-label", "input"]],
          [(h) => Styled.Input(h, "at", { kind: "time" }), ["input", "time"]]
        ]
        for (const [draw, keys] of kinds) {
          assert.deepStrictEqual(drawn(yield* mount(draw)), named("field", "label", "error", ...keys))
        }
      }))

    it.effect("replaced by the class of one field, on its main element only", () =>
      Effect.gen(function*() {
        const attrs = { class: "mine" }
        const list = ["positioner", "popup", "option", "option-check"]
        const kinds: ReadonlyArray<readonly [Draw, ReadonlyArray<string>]> = [
          [(h) => Styled.Input(h, "text", { attrs }), []],
          [(h) => Styled.Input(h, "text", { kind: "textarea", attrs }), []],
          [(h) => Styled.Input(h, "terms", { attrs }), ["checkbox"]],
          [(h) => Styled.Input(h, "color", { kind: "radio", required: true, attrs }), ["clearable", "choice", "check"]],
          [(h) => Styled.Input(h, "colors", { kind: "checkboxes", attrs }), ["choice", "check"]],
          [(h) => Styled.Input(h, "color", { kind: "select", attrs }), ["clearable", "clear"]],
          [(h) => Styled.Input(h, "colors", { kind: "multiple", attrs }), ["arrow", ...list]],
          [(h) => Styled.Input(h, "color", { kind: "autocomplete", attrs }), ["clearable", "clear", "empty", ...list]],
          [
            (h) => Styled.Input(h, "colors", { kind: "autocompletemultiple", attrs }),
            ["chips", "chip", "chip-remove", "empty", ...list]
          ],
          [(h) => Styled.Input(h, "count", { attrs }), ["number", "step"]],
          [(h) => Styled.Input(h, "count", { kind: "range", attrs }), ["range", "range-value"]],
          [(h) => Styled.Input(h, "born", { kind: "date", attrs }), ["date-part", "date-label", "input"]],
          [(h) => Styled.Input(h, "at", { kind: "time", attrs }), ["time"]]
        ]
        for (const [draw, keys] of kinds) {
          assert.deepStrictEqual(drawn(yield* mount(draw)), [...named("field", "label", "error", ...keys), "mine"])
        }
        const none = yield* mount((h) => Styled.Input(h, "text", { attrs: { class: undefined } }))
        assert.deepStrictEqual(drawn(none), named("field", "label", "error"))
      }))

    it.effect("are the button's own on submit, when it has some", () =>
      Effect.gen(function*() {
        const Saving = OmegaForm.init({ classes }).make("SavingForm", Schema.Struct({ a: Schema.String }), {
          save: () => Wait.make()
        })
        const pageWith = (own: string | undefined) =>
          Html.component(page).make({
            ...still,
            view: (h) =>
              Saving.Form(h, {
                view: ({ root, submit }) => root(h.form).children(submit(h.button.attr("class", own)).children("Save"))
              })
          })
        const shared = yield* HtmlPlay.make(pageWith(undefined), {})
        yield* shared.expect(save).toHaveAttribute("class", "c-submit")
        yield* shared.click(save)
        yield* shared.expect(save).toHaveAttributes({ class: "c-submit", "data-loading": "" })
        const own = yield* HtmlPlay.make(pageWith("mine"), {})
        yield* own.expect(save).toHaveAttribute("class", "mine")
      }))

    it.effect("don't reach what a custom wrapper draws, around a checkbox either", () =>
      Effect.gen(function*() {
        const Own = OmegaForm.init({ classes, wrapper: (h, _, control) => h.section(control) }).make("AllForm", All)
        assert.deepStrictEqual(drawn(yield* mount((h) => Own.Input(h, "terms"), Own)), named("check"))
        assert.deepStrictEqual(drawn(yield* mount((h) => Own.Input(h, "text"), Own)), named("input"))
      }))

    it.effect("are in the field of a custom renderer", () =>
      Effect.gen(function*() {
        const plain = OmegaForm.renderer<string>((h, f) => f.wrap(f.control(h.input.attr("class", f.classes.input))))
        const Own = OmegaForm.init({ classes, inputs: { plain } }).make("OwnForm", All)
        const Page = Html.component(page).make({
          ...still,
          view: (h) => Own.Form(h, { view: ({ root }) => root(h.form).children(Own.Input(h, "text", { kind: "plain" })) })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(Locator.tag("input")).toHaveAttribute("class", "c-input")
      }))

    it.effect("reach the sections and lists of AutoGen", () =>
      Effect.gen(function*() {
        const City = Schema.Struct({ city: Schema.String })
        const Drawn = OmegaForm.init({ classes }).make(
          "DrawnForm",
          Schema.Struct({ home: Schema.NullOr(City), work: Schema.NullOr(City), sites: Schema.Array(City) })
        )
        const Page = Html.component(page).make({
          ...still,
          view: (h) =>
            Drawn.Form(h, {
              props: { initial: { home: { city: "" } } },
              view: ({ root }) => root(h.form).children(Drawn.AutoGen(h))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        for (const key of ["section", "section-title", "section-add", "section-remove", "list-title"]) {
          yield* play.expect(mark(key)).toHaveAttribute("class", `c-${key}`)
        }
      }))

    it.effect("are only of the forms made with them", () =>
      Effect.gen(function*() {
        const Other = OmegaForm.init({ classes: { input: "other" } }).make("OtherForm", All)
        const Page = Html.component(page).make({
          ...still,
          view: (h) =>
            h.div(
              Plain.Form(h, {
                view: ({ root, submit }) =>
                  root(h.form.attr("id", "plain")).children(
                    Plain.Input(h, "count", { hint: "Before", tip: "Advice" }),
                    Plain.Errors(h),
                    Plain.Status(h),
                    submit(h.button).children("Save")
                  )
              }),
              Other.Form(h, {
                view: ({ root }) => root(h.form.attr("id", "other")).children(Other.Input(h, "text"))
              })
            )
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(mark("errors")).toExist()
        assert.deepStrictEqual(classesIn(play, Locator.attr("id", "plain")), [])
        assert.deepStrictEqual(classesIn(play, Locator.attr("id", "other")), ["other"])
      }))
  })
}
