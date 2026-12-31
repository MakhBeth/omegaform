import { assert, layer } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type Name = `f${Digit}` | `f${Exclude<Digit, 0>}${Digit}`

let decodes = 0
let views = new Map<string, number>()
const count = () => {
  const counted = { decodes, views, controls: views.get("OmegaFormControl") ?? 0 }
  decodes = 0
  views = new Map()
  return counted
}

// SAFETY: `index` runs from 0 to 99.
const names = Array.from({ length: 100 }, (_, index) => `f${index}` as Name)
const Text = Schema.String.check(Schema.isMinLength(1))
// Metadata asks too whether a field refuses "", with other options than a decode.
const Counted = Schema.String.check(
  Schema.makeFilter((_value, _ast, options) => {
    if (options.errors === "all") decodes++
    return true
  }),
  Schema.isMinLength(1)
)
const mismatch = "Passwords do not match"
// SAFETY: the record has exactly the 100 names, each a string field.
const fields = Object.fromEntries(names.map((name) => [name, Text])) as Record<Name, typeof Text>
const Hundred = Schema.Struct({ ...fields, password: Counted, confirmation: Text }).check(
  Schema.makeFilter(({ confirmation, password }) =>
    password === confirmation || { path: ["confirmation"], issue: mismatch }
  )
)
const HundredForm = OmegaForm.init().make("Hundred", Hundred)

const Message = UiSchema.TaggedEnum({ Sent: {} })
const initial = {
  ...Object.fromEntries(names.map((name) => [name, "x"])),
  password: "secret",
  confirmation: "secre"
}

const Page = Html.component({ name: "Page", model: Schema.Number, message: Message }).make({
  init: () => 0,
  update: ($) => $.model + 1,
  view: (h, sent) =>
    HundredForm.Form(h, {
      props: { initial },
      onEmit: { Submitted: () => Message.Sent() },
      view: ({ root, submit }) =>
        root(h.form).children(
          names.map((name) =>
            name === "f1"
              ? HundredForm.Input(h, name, { hint: "h", attrs: { autocomplete: "off" } })
              : HundredForm.Input(h, name)
          ),
          HundredForm.Input(h, "password"),
          HundredForm.Input(h, "confirmation"),
          HundredForm.Errors(h),
          h.output(`sent ${sent}`),
          submit(h.button).children("Save")
        )
    })
})

const RangeForm = OmegaForm.init().make("Range", Schema.Struct({ start: Text, end: Text, note: Text }))

const RangePage = Html.component({ name: "RangePage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    RangeForm.Form(h, {
      view: ({ root, values }) =>
        root(h.form).children(
          RangeForm.Input(h, "start"),
          RangeForm.Input(h, "end", { label: `End after ${values.start ?? ""}` }),
          RangeForm.Input(h, "note")
        )
    })
})

const Counting = Renderer.slowPhases({
  view: -1,
  onSlow: (slow) => {
    if (slow.phase === "view") views.set(slow.component, (views.get(slow.component) ?? 0) + 1)
  }
})

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const [first, password, confirmation] = [textbox("F0"), textbox("Password"), textbox("Confirmation")] as const
const save = HtmlLocator.role("button", { name: "Save" })
const output = HtmlLocator.role("status")
const summary = HtmlLocator.role("alert")

layer(Layer.mergeAll(TestHost.layer(), Counting), { buildPerTest: true })("a form with 100 fields", (it) => {
  it.effect("decodes only while errors are on show, once per draft", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      count()
      yield* play.type(first, "y")
      yield* play.type(first, "")
      assert.deepStrictEqual(count().decodes, 0)

      yield* play.type(first, "x")
      count()
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(new RegExp(mismatch))
      assert.deepStrictEqual(count().decodes, 1)

      yield* play.type(first, "y")
      yield* play.expect(summary).toHaveText(new RegExp(mismatch))
      assert.deepStrictEqual(count().decodes, 1)

      yield* play.type(password, "secre")
      yield* play.expect(confirmation).toHaveAttribute("aria-invalid", false)
      assert.deepStrictEqual(count().decodes, 1)

      yield* play.click(save)
      yield* play.expect(output).toHaveText("sent 1")
      assert.deepStrictEqual(count().decodes, 0)

      yield* play.type(first, "z")
      assert.deepStrictEqual(count().decodes, 0)
    }))

  it.effect("draws again only the fields that changed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, {})
      count()
      yield* play.type(first, "y")
      assert.deepStrictEqual(count().controls, 1)

      yield* play.click(save)
      yield* play.expect(summary).toHaveText(new RegExp(mismatch))
      assert.deepStrictEqual(count().controls, 1)

      yield* play.type(password, "secre")
      yield* play.expect(confirmation).toHaveAttribute("aria-invalid", false)
      assert.deepStrictEqual(count().controls, 2)
    }))

  it.effect("draws again a field whose options come from another one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(RangePage, {})
      const drawn = () => count().views.get("OmegaFormControl") ?? 0
      drawn()
      yield* play.type(textbox("Start"), "x")
      yield* play.expect(textbox("End after x")).toExist()
      assert.deepStrictEqual(drawn(), 2)

      yield* play.type(textbox("Note"), "y")
      assert.deepStrictEqual(drawn(), 1)
    }))
})
