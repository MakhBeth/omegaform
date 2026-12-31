import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

const Team = Schema.Struct({
  name: Schema.NonEmptyString,
  score: Schema.String,
  people: Schema.Array(Schema.Struct({ email: Schema.NonEmptyString }))
})

/** Each save is refused with the next of these. */
let refusals: ReadonlyArray<OmegaForm.Rejected> = []
let saves = 0
/** What the server waits for before it answers. */
let answers: Effect.Effect<void> = Effect.void

class SaveTeam extends Command.Service<SaveTeam>()("SaveTeam", { error: OmegaForm.Rejected }) {
  static readonly layer = Layer.fresh(this.toLayer(() =>
    Effect.suspend(() => {
      const refusal = refusals[saves++]
      return Effect.andThen(answers, refusal === undefined ? Effect.void : Effect.fail(refusal))
    })
  ))
}

const own = OmegaForm.renderer<string>((h, f) =>
  f.wrap(h.input.attrs({ ...f.attrs, "data-locked": `${f.locked} ${f.saving}` }).value(f.value ?? ""))
)

const TeamForm = OmegaForm.init({ inputs: { own } }).make("TeamForm", Team, { save: () => SaveTeam.make() })

const Page = Html.component({
  name: "Page",
  model: Schema.Boolean,
  message: UiSchema.TaggedEnum({ Closed: {} })
}).make({
  init: () => true,
  update: () => false,
  view: (h, isOpen) =>
    h.div(
      h.button.on("click", { _tag: "Closed" }).children("Close"),
      isOpen
        ? TeamForm.Form(h, {
            props: { initial: { name: "one", score: "5", people: [{ email: "ada@example.com" }] } },
            view: ({ array, clear, locked, reset, root, saving, submit }) => {
              const people = array("people")
              return root(h.form).children(
                TeamForm.Input(h, "name"),
                TeamForm.Input(h, "score", { kind: "own" }),
                people.rows.map((row) =>
                  row.root(h.div).children(
                    row.title(h.h2).children("Person"),
                    TeamForm.Input(h, `${row.path}.email`),
                    row.remove(h.button).children("Remove")
                  )
                ),
                people.add(h.button).children("Add"),
                TeamForm.Errors(h),
                reset(h.button).children("Reset"),
                clear(h.button).children("Clear"),
                submit(h.button).children("Save"),
                h.output(`locked ${locked}, saving ${saving}`)
              )
            }
          })
        : null
    )
})

const name = HtmlLocator.role("textbox", { name: "Name" })
const email = HtmlLocator.role("textbox", { name: "Email" })
const button = (label: string | RegExp) => HtmlLocator.role("button", { name: label })
const save = button("Save")
const output = Locator.tag("output")
const summary = Locator.attr("data-omega-form", "summary")

/** A lock that waits for `end`, and tells when nobody waits for it any longer. */
const lock = () => {
  const [gate, dropped] = [Deferred.makeUnsafe<void>(), Deferred.makeUnsafe<void>()]
  return {
    end: Deferred.succeed(gate, undefined),
    dropped: Deferred.await(dropped),
    isDropped: Effect.sync(() => Deferred.isDoneUnsafe(dropped)),
    refusal: new OmegaForm.Rejected({
      errors: [{ path: "", message: "Too many tries" }],
      lockedUntil: Deferred.await(gate).pipe(Effect.onInterrupt(() => Deferred.succeed(dropped, undefined)))
    })
  }
}

const openWith = (answer: Effect.Effect<void>, ...next: ReadonlyArray<OmegaForm.Rejected>) =>
  Effect.gen(function*() {
    refusals = next
    saves = 0
    answers = answer
    const play = yield* HtmlPlay.make(Page, {})
    yield* play.type(name, "mine")
    yield* play.click(save)
    return play
  })

const open = (...next: ReadonlyArray<OmegaForm.Rejected>) => openWith(Effect.void, ...next)

layer(Layer.mergeAll(TestHost.layer(), SaveTeam.layer), { buildPerTest: true })("a refusal with lockedUntil", (it) => {
  it.effect("locks the fields and the buttons until its effect is done, and keeps what people wrote", () =>
    Effect.gen(function*() {
      const { end, refusal } = lock()
      const play = yield* open(refusal)
      yield* play.expect(output).toHaveText("locked true, saving false")
      yield* play.expect(summary).toHaveText(/Too many tries/)
      for (const control of [name, email, button("Add"), button(/^Remove/)]) yield* play.expect(control).toBeDisabled()
      yield* play.expect(name).toHaveValue("mine")
      yield* play.expect(Locator.attr("name", "score")).toHaveAttribute("data-locked", "true false")
      // It may have the focus, so it isn't `disabled`.
      yield* play.expect(save).toHaveAttribute("aria-disabled", "true")
      yield* play.expect(save).toHaveAttribute("data-loading", false)
      yield* play.expect(button("Reset")).toHaveAttribute("disabled", false)
      yield* play.click(save)
      assert.strictEqual(saves, 1)

      yield* end
      yield* play.expect(output).toHaveText("locked false, saving false")
      for (const control of [name, email, button("Add"), button(/^Remove/)]) yield* play.expect(control).toHaveAttribute("disabled", false)
      yield* play.expect(name).toHaveValue("mine")
      yield* play.expect(summary).toHaveText(/Too many tries/)
      yield* play.expect(save).toHaveAttribute("aria-disabled", false)
      yield* play.click(save)
      assert.strictEqual(saves, 2)
    }))

  for (const [label, value] of [["Reset", "one"], ["Clear", ""]] as const) {
    it.effect(`stays after a ${label.toLowerCase()}`, () =>
      Effect.gen(function*() {
        const { end, isDropped, refusal } = lock()
        const play = yield* open(refusal)
        yield* play.click(button(label))
        yield* play.expect(name).toHaveValue(value)
        yield* play.expect(output).toHaveText("locked true, saving false")
        yield* play.expect(name).toBeDisabled()
        yield* play.click(save)
        assert.strictEqual(saves, 1)
        assert.isFalse(yield* isDropped)
        yield* end
        yield* play.expect(output).toHaveText("locked false, saving false")
        yield* play.expect(name).toHaveAttribute("disabled", false)
      }))
  }

  for (const [label, value] of [["Reset", "one"], ["Clear", ""]] as const) {
    it.effect(`comes with a refusal after a ${label.toLowerCase()} too, without the errors`, () =>
      Effect.gen(function*() {
        const { end, refusal } = lock()
        const late = Deferred.makeUnsafe<void>()
        const play = yield* openWith(Deferred.await(late), refusal)
        yield* play.expect(output).toHaveText("locked false, saving true")
        yield* play.click(button(label))
        yield* Deferred.succeed(late, undefined)
        yield* play.expect(output).toHaveText("locked true, saving false")
        yield* play.expect(name).toBeDisabled()
        yield* play.expect(name).toHaveValue(value)
        yield* play.expect(Locator.text("Too many tries")).toHaveCount(0)
        yield* play.click(save)
        assert.strictEqual(saves, 1)
        yield* end
        yield* play.expect(output).toHaveText("locked false, saving false")
        yield* play.expect(name).toHaveAttribute("disabled", false)
      }))
  }

  it.effect("comes again with the next refusal", () =>
    Effect.gen(function*() {
      const [first, second] = [lock(), lock()]
      const play = yield* open(first.refusal, second.refusal)
      yield* first.end
      yield* play.expect(output).toHaveText("locked false, saving false")
      yield* play.click(save)
      yield* play.expect(output).toHaveText("locked true, saving false")
      assert.isFalse(yield* second.isDropped)
      yield* second.end
      yield* play.expect(output).toHaveText("locked false, saving false")
    }))

  it.effect("stops its effect when the form leaves the page", () =>
    Effect.gen(function*() {
      const { dropped, refusal } = lock()
      const play = yield* open(refusal)
      yield* play.click(button("Close"))
      yield* play.expect(name).toHaveCount(0)
      yield* dropped
    }))

  it.effect("leaves the errors as JSON says them", () =>
    Effect.gen(function*() {
      const codec = Schema.toCodecJson(OmegaForm.Rejected)
      const errors = [{ path: "name", message: "Taken" }]
      const sent = yield* Schema.encodeEffect(codec)(new OmegaForm.Rejected({ errors }))
      assert.deepStrictEqual(yield* Schema.decodeEffect(codec)(sent), new OmegaForm.Rejected({ errors }))
    }))

  it.effect("locks nothing without it", () =>
    Effect.gen(function*() {
      const play = yield* open(new OmegaForm.Rejected({ errors: [{ path: "name", message: "Taken" }] }))
      yield* play.expect(output).toHaveText("locked false, saving false")
      yield* play.expect(name).toHaveAttribute("disabled", false)
    }))
})
