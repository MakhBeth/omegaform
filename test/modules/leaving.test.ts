import { layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Input from "../../src/Input.ts"
import * as Leaving from "../../src/Leaving.ts"
import { make } from "./forms.ts"

const NameForm = make("NameForm", Schema.Struct({ name: Schema.String })).pipe(Leaving.withQuestion)

const Message = UiSchema.TaggedEnum({ AskedToClose: {}, Closed: {}, Stayed: {} })

/** A dialog with a form in it. */
const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ asks: Schema.Boolean }),
  model: Schema.Literals(["open", "closing", "closed"]),
  message: Message
}).make({
  init: () => "open",
  update: { AskedToClose: () => "closing", Closed: () => "closed", Stayed: () => "open" },
  view: (h, state) =>
    h.div(
      h.button.on("click", Message.AskedToClose()).children("Close"),
      state === "closed"
        ? null
        : Leaving.make(h, {
            props: { closing: state === "closing" },
            onEmit: { Closed: () => Message.Closed(), Stayed: () => Message.Stayed() },
            view: ({ asking, discard, question, stay }) =>
              h.div(
                NameForm(h, {
                  props: { initial: { name: "Ada" }, askBeforeLeaving: h.props.asks },
                  view: (form) => form.root(h.form).children(Input.text(form, "name"))
                }),
                asking
                  ? question(h.div).attr("data-testid", "question").children(
                      stay(h.button).children("Stay"),
                      discard(h.button).children("Discard")
                    )
                  : null
              )
          })
    )
})

const name = HtmlLocator.role("textbox", { name: "Name (optional)" })
const button = (name: string) => HtmlLocator.role("button", { name })
const question = Locator.testId("question")

layer(TestHost.layer(), { buildPerTest: true })("Leaving", (it) => {
  it.effect("asks before changes are lost, and people can stay or discard them", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, { asks: true })
      yield* play.type(name, "Grace")
      yield* play.click(button("Close"))
      yield* play.expect(question).toHaveCount(1)
      yield* play.click(button("Stay"))
      yield* play.expect(question).toHaveCount(0)
      yield* play.expect(name).toHaveValue("Grace")
      yield* play.click(button("Close"))
      yield* play.click(button("Discard"))
      yield* play.expect(name).toHaveCount(0)
    }))

  it.effect("asks nothing without changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, { asks: true })
      yield* play.click(button("Close"))
      yield* play.expect(name).toHaveCount(0)
    }))

  it.effect("asks nothing for a form with nothing to lose", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Page, { asks: false })
      yield* play.type(name, "Grace")
      yield* play.click(button("Close"))
      yield* play.expect(name).toHaveCount(0)
    }))
})
