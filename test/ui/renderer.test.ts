import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Exit, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { vi } from "vitest"
import { OmegaForm } from "../../src/index.ts"
import { Accepted, checkbox } from "./checkbox.ts"
import { rating } from "./stars.ts"

const form = OmegaForm.init({ inputs: { rating } })

const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const page = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

const save = HtmlLocator.role("button", { name: "Save" })
const star = (name: string) => HtmlLocator.role("radio", { name })
const group = HtmlLocator.role("radiogroup", { name: "Score" })

const Score = Schema.Number.check(Schema.isGreaterThanOrEqualTo(1))
const ScoreForm = form.make("ScoreForm", Schema.Struct({ score: Score }))
const ScorePage = Html.component(page).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    ScoreForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          ScoreForm.Input(h, "score", { kind: "rating" }),
          submit(h.button).children("Save")
        )
    })
})

const Text = Schema.String.check(Schema.isMinLength(2))
const tooShort = "Enter at least 2 characters"

const marked = (mark: string) =>
  OmegaForm.renderer<string>((h, f) =>
    f.wrap(
      h.div.attr("data-mark", mark).children(
        f.control(h.input).value(f.value ?? "").on("input", ({ value }) => f.change(value))
      )
    )
  )

const errorFirst: OmegaForm.Wrapper = (h, f, control) =>
  h.section.attr("class", "field").children(
    h.label.attrs({ id: f.labelId, for: f.id }).children(f.label),
    f.error === undefined ? null : h.p.attr("id", f.errorId).children(f.error),
    control
  )

layer(TestHost.layer(), { buildPerTest: true })("a registered renderer", (it) => {
  it.effect("gets options only for a field with a choice", () =>
    Effect.gen(function*() {
      const seen: Record<string, ReadonlyArray<unknown>> = {}
      const noting = <V>() =>
        OmegaForm.renderer<V>((h, f) => {
          seen[f.label] = f.options.map(({ value }) => value)
          return f.wrap(f.control(h.input))
        })
      const NotedForm = OmegaForm.init({ inputs: { noted: noting<string>(), picked: noting<"S" | "M">() } })
        .make("NotedForm", Schema.Struct({ name: Text, size: Schema.Literals(["S", "M"]) }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          NotedForm.Form(h, {
            props: { initial: { name: "Ada", size: "M" } },
            view: ({ root }) =>
              root(h.form).children(
                NotedForm.Input(h, "name", { kind: "noted" }),
                NotedForm.Input(h, "size", { kind: "picked" })
              )
          })
      })
      yield* HtmlPlay.make(Page, {})
      assert.deepStrictEqual(seen, { Name: [], Size: ["S", "M"] })
    }))

  it.effect("edits the field of the path, whatever the options carry", () =>
    Effect.gen(function*() {
      const stored = { path: "name", kind: "rating" } as const
      const PathForm = form.make("PathForm", Schema.Struct({ name: Schema.String, score: Schema.Number }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          PathForm.Form(h, {
            props: { initial: { name: "Ada" } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(PathForm.Input(h, "score", stored), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(star("3 stars"))
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { name: "Ada", score: 3 } })])
    }))

  it.effect("draws every field in the wrapper from init", () =>
    Effect.gen(function*() {
      const WrappedForm = OmegaForm.init({ wrapper: errorFirst })
        .make("WrappedForm", Schema.Struct({ first: Text, last: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          WrappedForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                WrappedForm.Input(h, "first"),
                WrappedForm.Input(h, "last"),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(Locator.className("field")).toHaveCount(2)
      yield* play.click(save)
      const form = play.root.query(Locator.tag("form")) ?? assert.fail("no form")
      assert.deepStrictEqual(
        Locator.elements(form).flatMap(({ tag }) => tag === "section" || tag === "p" || tag === "input" ? [tag] : []),
        ["section", "p", "input", "section", "p", "input"]
      )
      for (const name of ["first", "last"]) {
        const describedBy = play.root.query(Locator.attr("name", name))?.attrs?.["aria-describedby"]
          ?? assert.fail("no description")
        yield* play.expect(Locator.attr("id", describedBy)).toHaveText(tooShort)
      }
    }))

  it.effect("keeps the focus in a wrapper that swaps the hint and the error", () =>
    Effect.gen(function*() {
      const SwapForm = OmegaForm.init({
        wrapper: (h, f, control) =>
          h.section(
            h.label.attrs({ id: f.labelId, for: f.id }).children(f.label),
            f.error === undefined ? h.p.children("No error") : null,
            control,
            f.error === undefined ? null : h.p.attr("id", f.errorId).children(f.error)
          )
      }).make("SwapForm", Schema.Struct({ first: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          SwapForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(SwapForm.Input(h, "first"), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const first = Locator.attr("name", "first")
      yield* play.click(save)
      yield* play.expect(Locator.text("No error")).toBeAbsent()
      yield* play.focus(first)
      yield* play.type(first, "Ada")
      yield* play.expect(Locator.text("No error")).toExist()
      yield* play.expect(first).toBeFocused()
    }))

  it.effect("draws a checkbox in the wrapper from init, with its label beside it", () =>
    Effect.gen(function*() {
      const TermsForm = OmegaForm.init({
        wrapper: (h, f, control) => {
          const label = h.label.attrs({ id: f.labelId, for: f.id }).children(f.label, f.optional)
          return h.section(
            f.labelBeside ? null : label,
            f.error === undefined ? h.p.children("No error") : null,
            control,
            f.labelBeside ? label : null,
            f.error === undefined ? null : h.p.attr("id", f.errorId).children(f.error)
          )
        }
      }).make("TermsForm", Schema.Struct({ first: Text, terms: Accepted }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          TermsForm.Form(h, {
            view: ({ root, submit }) =>
              root(h.form).children(
                TermsForm.Input(h, "first"),
                TermsForm.Input(h, "terms", { required: false }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const form = play.root.query(Locator.tag("form")) ?? assert.fail("no form")
      assert.deepStrictEqual(
        Locator.elements(form).flatMap(({ tag }) => tag === "label" || tag === "input" ? [tag] : []),
        ["label", "input", "input", "label", "input"]
      )
      const box = HtmlLocator.role("checkbox", { name: "Terms" })
      yield* play.click(save)
      yield* play.expect(Locator.text("Accept the terms")).toExist()
      yield* play.focus(box)
      yield* play.click(box)
      yield* play.expect(Locator.text("Accept the terms")).toBeAbsent()
      yield* play.expect(box).toBeFocused()
    }))

  it.effect("lets a renderer skip the wrapper", () =>
    Effect.gen(function*() {
      const TermsForm = OmegaForm.init({ inputs: { checkbox } }).make("TermsForm", Schema.Struct({ terms: Accepted }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          TermsForm.Form(h, {
            props: { initial: { terms: false } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                TermsForm.Input(h, "terms", { kind: "checkbox", hint: "Read them first" }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const box = HtmlLocator.role("checkbox", { name: "Terms" })
      const describedBy = () => play.root.query(box)?.attrs?.["aria-describedby"]?.split(" ") ?? []

      yield* play.click(save)
      const [hintId = "", errorId = "", ...rest] = describedBy()
      assert.deepStrictEqual(rest, [])
      yield* play.expect(Locator.attr("id", hintId)).toHaveText("Read them first")
      yield* play.expect(Locator.attr("id", errorId)).toHaveText("Accept the terms")

      yield* play.click(box)
      assert.deepStrictEqual(describedBy(), [hintId])
      yield* play.expect(Locator.attr("id", errorId)).toBeAbsent()
    }))

  it.effect("draws a registered type", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScorePage, {})
      yield* play.click(star("3 stars"))
      yield* play.expect(star("3 stars")).toBeChecked()
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { score: 3 } })])
    }))

  it.effect("names and describes a control drawn in a component", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScorePage, {})
      yield* play.expect(group).toExist()
      yield* play.expect(group).toHaveAttributes({ "aria-invalid": false, "aria-describedby": false })
      yield* play.click(save)
      yield* play.expect(group).toHaveAttribute("aria-invalid", "true")
      const describedBy = play.root.query(group)?.attrs?.["aria-describedby"] ?? assert.fail("no description")
      yield* play.expect(Locator.attr("id", describedBy)).toHaveText("Enter a value")
    }))

  it.effect("overrides a built-in for every field of that type", () =>
    Effect.gen(function*() {
      const NamesForm = OmegaForm.init({ inputs: { string: marked("string") } })
        .make("NamesForm", Schema.Struct({ first: Schema.String, last: Schema.String }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          NamesForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                NamesForm.Input(h, "first"),
                NamesForm.Input(h, "last"),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(Locator.attr("data-mark", "string")).toHaveCount(2)
      yield* play.type(Locator.attr("name", "first"), "Ada")
      yield* play.type(Locator.attr("name", "last"), "Lovelace")
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { first: "Ada", last: "Lovelace" } })])
    }))

  it.effect("tells an encoded date from an unknown value", () =>
    Effect.gen(function*() {
      const Opaque = Schema.declare((value): value is string => typeof value === "string")
      const MixedForm = OmegaForm.init({ inputs: { date: marked("date"), unknown: marked("unknown") } })
        .make("MixedForm", Schema.Struct({ birthday: Schema.DateFromString, opaque: Opaque }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          MixedForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(MixedForm.Input(h, "birthday"), MixedForm.Input(h, "opaque"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const drawnBy = (mark: string) => Locator.inside(Locator.attr("data-mark", mark), Locator.tag("input"))
      yield* play.expect(drawnBy("date")).toHaveAttribute("name", "birthday")
      yield* play.expect(drawnBy("unknown")).toHaveAttribute("name", "opaque")
    }))

  it.effect("draws an unregistered type with an override of unknown", () =>
    Effect.gen(function*() {
      const warn = yield* Effect.acquireRelease(
        Effect.sync(() => vi.spyOn(console, "warn").mockImplementation(() => {})),
        (spy) => Effect.sync(() => spy.mockRestore())
      )
      const LooseForm = OmegaForm.init({ inputs: { unknown: marked("unknown") } })
        .make("LooseForm", Schema.Struct({ name: Schema.String }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          LooseForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            // SAFETY: the compiler refuses the kind, which can still arrive at runtime.
            view: ({ root }) => root(h.form).children(LooseForm.Input(h, "name", { kind: "nope" as "unknown" }))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(Locator.attr("data-mark", "unknown")).toExist()
      assert.strictEqual(warn.mock.calls.length, 1)
    }))

  it.effect("keeps the built-in when no entry matches", () =>
    Effect.gen(function*() {
      const NameForm = form.make("NameForm", Schema.Struct({ name: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          NameForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) => root(h.form).children(NameForm.Input(h, "name"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveAttribute("type", "text")
      yield* play.expect(HtmlLocator.role("radiogroup")).toBeAbsent()
    }))

  it.effect("hands the renderer its field", () =>
    Effect.gen(function*() {
      const probe = OmegaForm.renderer<string>((h, f) =>
        h.output
          .attrs({ id: f.id, "data-path": f.path, "data-required": String(f.required) })
          .children([f.label, ...f.errors].join("|"))
      )
      const ProbeForm = OmegaForm.init({ inputs: { probe } })
        .make("ProbeForm", Schema.Struct({ needed: Text, forced: Schema.String, free: Schema.String }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          ProbeForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                ProbeForm.Input(h, "needed", { kind: "probe" }),
                ProbeForm.Input(h, "forced", { kind: "probe", label: "My label", required: true }),
                ProbeForm.Input(h, "free", { kind: "probe" }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const at = (path: string) => Locator.attr("data-path", path)
      yield* play.expect(at("needed")).toHaveAttributes({ id: /./, "data-required": "true" })
      yield* play.expect(at("needed")).toHaveText("Needed")
      yield* play.expect(at("forced")).toHaveAttribute("data-required", "true")
      yield* play.expect(at("forced")).toHaveText("My label")
      yield* play.expect(at("free")).toHaveAttribute("data-required", "false")
      yield* play.click(save)
      yield* play.expect(at("needed")).toHaveText(`Needed|${tooShort}`)
    }))

  it.effect("empties a field and reads its metadata", () =>
    Effect.gen(function*() {
      const emptying = OmegaForm.renderer<number>((h, f) =>
        h.button.attr("type", "button").on("click", f.clear()).children(`${f.meta?.type} ${String(f.value)}`)
      )
      const CountForm = OmegaForm.init({ inputs: { emptying } })
        .make("CountForm", Schema.Struct({ count: Schema.Number }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          CountForm.Form(h, {
            props: { initial: { count: 3 } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) => root(h.form).children(CountForm.Input(h, "count", { kind: "emptying" }))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.click(HtmlLocator.role("button", { name: "number 3" }))
      yield* play.expect(HtmlLocator.role("button", { name: "number undefined" })).toExist()
    }))

  it.effect("sends blur only for a field that drives the UI", () =>
    Effect.gen(function*() {
      const blurring = OmegaForm.renderer<string>((h, f) =>
        f.wrap(
          f.control(h.input).value(f.value ?? "")
            .on("input", ({ value }) => f.change(value))
            .on("blur", f.blur())
        )
      )
      const BlurForm = OmegaForm.init({ inputs: { blurring } })
        .make("BlurForm", Schema.Struct({ checked: Text, plain: Text }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          BlurForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(
                BlurForm.Input(h, "checked", { kind: "blurring", validateOnBlur: true }),
                BlurForm.Input(h, "plain", { kind: "blurring" })
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      for (const path of ["plain", "checked"]) {
        const control = Locator.attr("name", path)
        yield* play.focus(control)
        yield* play.type(control, "x")
        yield* play.blur(control)
      }
      yield* play.expect(Locator.attr("name", "checked")).toHaveAttribute("aria-invalid", "true")
      yield* play.expect(Locator.attr("name", "plain")).toHaveAttribute("aria-invalid", false)
      yield* play.expect(Locator.text(tooShort)).toHaveCount(1)
    }))

  it.effect("writes no option of Input as an attribute", () =>
    Effect.gen(function*() {
      const BioForm = form.make("BioForm", Schema.Struct({ bio: Schema.String }))
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          BioForm.Form(h, {
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root }) =>
              root(h.form).children(
                BioForm.Input(h, "bio", {
                  kind: "textarea",
                  label: "About you",
                  hint: "A few lines",
                  tip: "Say what you like",
                  validateOnBlur: true,
                  attrs: { rows: "4" }
                })
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const attributes = play.root.query(Locator.tag("textarea"))?.attrs ?? assert.fail("no textarea")
      assert.strictEqual(attributes["rows"], "4")
      for (const option of ["label", "hint", "tip", "kind", "type", "attrs", "validateOnBlur", "validateonblur"]) {
        assert.notProperty(attributes, option)
      }
      assert.notInclude(Object.values(attributes).map(String), "[object Object]")
    }))
})

let answer = Deferred.makeUnsafe<null, OmegaForm.Rejected>()

class SaveScore extends Command.Service<SaveScore>()("SaveScore", {
  args: {},
  success: Schema.Null,
  error: OmegaForm.Rejected
}) {
  static readonly layer = Layer.fresh(this.toLayer(() => Effect.suspend(() => Deferred.await(answer))))
}

const SavedForm = form.make("SavedForm", Schema.Struct({ score: Score }), { save: () => SaveScore.make({}) })

layer(Layer.mergeAll(TestHost.layer(), SaveScore.layer), { buildPerTest: true })("a renderer while saving", (it) => {
  it.effect("disables a control drawn in a component while saving", () =>
    Effect.gen(function*() {
      answer = Deferred.makeUnsafe()
      const Page = Html.component(page).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) =>
          SavedForm.Form(h, {
            props: { initial: { score: 2 } },
            onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
            view: ({ root, submit }) =>
              root(h.form).children(
                SavedForm.Input(h, "score", { kind: "rating" }),
                submit(h.button).children("Save")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const names = ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"]
      yield* play.click(save)
      for (const name of names) yield* play.expect(star(name)).toBeDisabled()
      assert.isTrue(Exit.isFailure(yield* Effect.exit(play.click(star("4 stars")))))
      yield* play.expect(star("2 stars")).toBeChecked()
      yield* Deferred.succeed(answer, null)
      for (const name of names) yield* play.expect(star(name)).toBeDisabled(false)
      yield* play.click(star("4 stars"))
      yield* play.expect(star("4 stars")).toBeChecked()
    }))
})
