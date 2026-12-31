import { layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"
import { make } from "./forms.ts"

const Note = Schema.Struct({ text: Schema.NonEmptyString, revision: Schema.Finite })
type Note = typeof Note.Type

let answer = Deferred.makeUnsafe<Note, Form.Rejected>()

class SaveNote extends Command.Service<SaveNote>()("SaveNote", { success: Note, error: Form.Rejected }) {
  static readonly layer = Layer.fresh(this.toLayer(() => Effect.suspend(() => Deferred.await(answer))))
}

const saving = make("NoteForm", Note).pipe(Form.withSave(() => SaveNote.make()))

const Clicked = UiSchema.TaggedEnum({ Clicked: {} })

/** Writes in the form while it saves, as an edit does that slips in before the fields are locked. */
const Write = Html.component({ name: "Write", model: Schema.Null, message: Clicked }).make({
  init: () => null,
  update: ($) => $.send(saving, Form.write(saving, "text", "later")),
  view: (h) => h.button.attr("type", "button").on("click", Clicked.Clicked()).children("Write")
})

const pageOf = (NoteForm: typeof saving) =>
  Html.component({ name: "Page", model: Note, message: UiSchema.TaggedEnum({ Loaded: {}, Submitted: {} }) }).make({
    init: () => ({ text: "one", revision: 1 }),
    update: { Loaded: () => ({ text: "theirs", revision: 3 }), Submitted: ($) => $.model },
    view: (h, initial) =>
      h.div(
        h.button.on("click", { _tag: "Loaded" }).children("Load"),
        NoteForm(h, {
          props: { initial },
          onEmit: { Submitted: () => ({ _tag: "Submitted" }) },
          view: (form) =>
            form.root(h.form).children(
              Input.text(form, "text"),
              Write(h, {}),
              Form.reset(form)(h.button).children("Reset"),
              form.submit(h.button).children("Save"),
              h.output(`${JSON.stringify(form.values.revision)} ${form.isDirty} ${Form.isLocked(form)} ${form.saving}`)
            )
        })
      )
  })

const text = HtmlLocator.role("textbox", { name: "Text" })
const button = (name: string) => HtmlLocator.role("button", { name })
const output = Locator.tag("output")

const open = (NoteForm: typeof saving) =>
  Effect.suspend(() => {
    answer = Deferred.makeUnsafe()
    return HtmlPlay.make(pageOf(NoteForm), {})
  })

const saved = Effect.suspend(() => Deferred.succeed(answer, { text: "ONE", revision: 2 }))

const winning = {
  "with the form first": Form.withFollowInitial(saving, (note) => note, { answerWins: true }),
  "in a pipe": saving.pipe(Form.withFollowInitial((note: Note) => note, { answerWins: true }))
}

layer(Layer.mergeAll(TestHost.layer(), SaveNote.layer), { buildPerTest: true })("a save", (it) => {
  for (const [way, NoteForm] of Object.entries(winning)) {
    it.effect(`whose answer wins takes the place of a later edit, ${way}`, () =>
      Effect.gen(function*() {
        const play = yield* open(NoteForm)
        yield* play.click(button("Save"))
        yield* play.click(button("Write"))
        yield* play.expect(text).toHaveValue("later")
        yield* saved
        yield* play.expect(text).toHaveValue("ONE")
        yield* play.expect(output).toHaveText("2 false false false")
      }))
  }

  it.effect("whose answer wins gives way to an initial that came meanwhile, and the edit goes too", () =>
    Effect.gen(function*() {
      const play = yield* open(winning["in a pipe"])
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* play.click(button("Load"))
      yield* saved
      yield* play.expect(text).toHaveValue("theirs")
      yield* play.expect(output).toHaveText("3 false false false")
    }))

  it.effect("keeps a later edit when the answer has nothing to follow", () =>
    Effect.gen(function*() {
      const play = yield* open(Form.withFollowInitial(saving, () => undefined, { answerWins: true }))
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* saved
      yield* play.expect(output).toHaveText("1 true false false")
    }))

  it.effect("keeps a later edit without that option", () =>
    Effect.gen(function*() {
      const play = yield* open(saving.pipe(Form.withFollowInitial((note: Note) => note)))
      yield* play.click(button("Save"))
      yield* play.click(button("Write"))
      yield* saved
      yield* play.expect(output).toHaveText("1 true false false")
      yield* play.expect(text).toHaveValue("later")
    }))

  for (const [title, NoteForm] of [["", saving], [" that follows its initial", winning["in a pipe"]]] as const) {
    it.effect(`can lock a form${title} until an effect is done, also after a reset`, () =>
      Effect.gen(function*() {
        const refuse = (lockedUntil: Effect.Effect<void>) =>
          Deferred.fail(answer, new Form.Rejected({ errors: [{ path: "text", message: "Taken" }], lockedUntil }))
        const play = yield* open(NoteForm)
        const gate = Deferred.makeUnsafe<void>()
        yield* play.type(text, "mine")
        yield* play.click(button("Save"))
        yield* refuse(Deferred.await(gate))
        yield* play.expect(output).toHaveText("1 true true false")
        yield* play.expect(text).toBeDisabled()
        yield* Deferred.succeed(gate, undefined)
        yield* play.expect(output).toHaveText("1 true false false")
        yield* play.expect(text).toHaveAttribute("disabled", false)
        yield* play.expect(text).toHaveValue("mine")

        answer = Deferred.makeUnsafe()
        yield* play.click(button("Save"))
        yield* refuse(Effect.never)
        yield* play.expect(text).toBeDisabled()
        yield* play.click(button("Reset"))
        yield* play.expect(text).toHaveValue("one")
        yield* play.expect(output).toHaveText("1 false true false")
        yield* play.expect(text).toBeDisabled()
      }))

    it.effect(`can lock a form${title} that was reset while it saved, without the errors`, () =>
      Effect.gen(function*() {
        const play = yield* open(NoteForm)
        const gate = Deferred.makeUnsafe<void>()
        yield* play.type(text, "mine")
        yield* play.click(button("Save"))
        yield* play.click(button("Reset"))
        yield* Deferred.fail(
          answer,
          new Form.Rejected({ errors: [{ path: "text", message: "Taken" }], lockedUntil: Deferred.await(gate) })
        )
        yield* play.expect(output).toHaveText("1 false true false")
        yield* play.expect(text).toBeDisabled()
        yield* play.expect(text).toHaveValue("one")
        yield* play.expect(text).toHaveAttribute("aria-invalid", false)
        yield* Deferred.succeed(gate, undefined)
        yield* play.expect(output).toHaveText("1 false false false")
        yield* play.expect(text).toHaveAttribute("disabled", false)
      }))
  }
})
