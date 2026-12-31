import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Input from "../../src/Input.ts"
import { withUnions } from "../../src/Form.ts"
import { make } from "../modules/forms.ts"

const Size = Schema.Enum({ Unknown: "", Small: "small" })
const ParcelForm = withUnions(make("ParcelForm", Schema.Union([
  Schema.Struct({ kind: Schema.Literal("letter"), note: Schema.NullOr(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("box"), note: Schema.optionalKey(Size) })
])))

const Sent = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ kind: Schema.Literals(["letter", "box"]) }),
  model: Schema.Null,
  message: Sent,
  events: Sent
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    ParcelForm(h, {
      props: { initial: { kind: h.props.kind, note: "small" } },
      onEmit: { Submitted: ({ value }) => Sent.Sent({ value }) },
      view: ({ root, submit }) => root(h.form).children(Input.text(ParcelForm, "note"), submit(h.button).children("Save"))
    })
})

layer(TestHost.layer(), { buildPerTest: true })("a text box somebody emptied", (it) => {
  it.effect.each([
    { kind: "letter", value: { kind: "letter", note: null } },
    // Not the empty choice of `Size`: nobody chose it.
    { kind: "box", value: { kind: "box" } }
  ] as const)("says nothing, in the way of the branch: $kind", ({ kind, value }) =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, { kind })
      yield* play.type(Locator.attr("name", "note"), "")
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      assert.deepStrictEqual(play.root.emitted, [Sent.Sent({ value })])
    }))
})
