import { assert, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Settings = Schema.Struct({ name: Schema.NonEmptyString, revision: Schema.Finite })

  let sent: Array<typeof Settings.Type> = []
  let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()

  class SaveSettings extends Command.Service<SaveSettings>()("SaveSettings", {
    args: { settings: Schema.toType(Settings) },
    error: OmegaForm.Rejected
  }) {
    static readonly layer = Layer.fresh(this.toLayer(({ settings }) =>
      Effect.suspend(() => {
        sent.push(settings)
        return Deferred.await(answer)
      })
    ))
  }

  const save = (settings: typeof Settings.Type) => SaveSettings.make({ settings })

  const Loaded = UiSchema.TaggedEnum({ Loaded: { name: Schema.String, revision: Schema.Finite } })

  /** A page that reads its record again: each button is an answer of the server. */
  const pageOf = (followInitial: boolean, start = "one") => {
    const form = OmegaForm.init().make("SettingsForm", Settings, { followInitial, save })
    const Write = Html.component({
      name: "Write",
      props: Schema.Struct({ name: Schema.String }),
      model: Schema.Null,
      message: UiSchema.TaggedEnum({ Clicked: {} })
    }).make({
      init: () => null,
      update: ($) => $.send(form.Form, form.write("name", $.props.name)),
      view: (h) => h.button.attr("type", "button").on("click", { _tag: "Clicked" }).children(`Write ${h.props.name}`)
    })
    return Html.component({ name: "Page", model: Settings, message: Loaded }).make({
      init: () => ({ name: start, revision: 1 }),
      update: (_, { name, revision }) => ({ name, revision }),
      view: (h, record) =>
        h.div(
          h.button.on("click", Loaded.Loaded({ name: "one", revision: 1 })).children("Load one"),
          h.button.on("click", Loaded.Loaded({ name: "two", revision: 2 })).children("Load two"),
          h.button.on("click", Loaded.Loaded({ name: "two", revision: 1 })).children("Load two, same revision"),
          h.button.on("click", Loaded.Loaded({ name: "three", revision: 3 })).children("Load three"),
          form.Form(h, {
            props: { initial: { ...record } },
            view: ({ clear, isDirty, reset, root, submit, values }) =>
              root(h.form).children(
                form.Input(h, "name"),
                form.Errors(h),
                h.output(`${JSON.stringify(values.revision)} ${isDirty}`),
                Write(h, { key: "one", props: { name: "one" } }),
                Write(h, { key: "mine", props: { name: "mine" } }),
                reset(h.button).children("Reset"),
                clear(h.button).children("Clear"),
                submit(h.button).children("Save")
              )
          })
        )
    })
  }

  const name = HtmlLocator.role("textbox", { name: "Name" })
  const button = (label: string) => HtmlLocator.role("button", { name: label })
  const output = Locator.tag("output")
  const summary = Locator.attr("data-omega-form", "summary")

  const open = (followInitial = true, start?: string) =>
    Effect.suspend(() => {
      sent = []
      answer = Deferred.makeUnsafe()
      return HtmlPlay.make(pageOf(followInitial, start), {})
    })

  const accept = Effect.suspend(() => Deferred.succeed(answer, undefined))
  const refuse = Effect.suspend(() =>
    Deferred.fail(answer, new OmegaForm.Rejected({ errors: [{ path: "", message: "Out of date" }] }))
  )

  layer(Layer.mergeAll(TestHost.layer(), SaveSettings.layer), { buildPerTest: true })("a new initial", (it) => {
    it.effect("is taken by a form with nothing unsaved, hidden fields too", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Load two"))
        yield* play.expect(name).toHaveValue("two")
        yield* play.expect(output).toHaveText("2 false")
      }))

    it.effect("changes nothing without the option", () =>
      Effect.gen(function*() {
        const play = yield* open(false)
        yield* play.click(button("Load two"))
        yield* play.expect(name).toHaveValue("one")
        yield* play.expect(output).toHaveText("1 false")
      }))

    it.effect("with the same values changes nothing", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "")
        yield* play.click(button("Save"))
        yield* play.click(button("Load one"))
        yield* play.expect(summary).toHaveText(/Name/)
        yield* play.click(button("Reset"))
        yield* play.expect(name).toHaveValue("one")
      }))

    it.effect("waits while something is unsaved, until a reset takes the newest", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "mine")
        yield* play.click(button("Load two"))
        yield* play.click(button("Load three"))
        yield* play.expect(name).toHaveValue("mine")
        yield* play.expect(output).toHaveText("1 true")
        yield* play.click(button("Reset"))
        yield* play.expect(name).toHaveValue("three")
        yield* play.expect(output).toHaveText("3 false")
      }))

    it.effect("doesn't change a text under the fingers of somebody who undoes an edit", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "mine")
        yield* play.click(button("Load two"))
        yield* play.type(name, "one")
        yield* play.expect(output).toHaveText("1 false")
        yield* play.click(button("Load three"))
        yield* play.expect(name).toHaveValue("one")
        yield* play.expect(output).toHaveText("1 false")
      }))

    it.effect("waits for people in a control, not for a value the page writes", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Write one"))
        yield* play.click(button("Load two"))
        yield* play.expect(name).toHaveValue("two")
      }))

    it.effect("is taken when the page writes the starting value back", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Write mine"))
        yield* play.click(button("Load two"))
        yield* play.expect(output).toHaveText("1 true")
        yield* play.click(button("Write one"))
        yield* play.expect(name).toHaveValue("two")
        yield* play.expect(output).toHaveText("2 false")
      }))

    it.effect("is taken after a save", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "two")
        yield* play.click(button("Save"))
        yield* accept
        yield* play.expect(output).toHaveText("1 false")
        yield* play.click(button("Load two"))
        yield* play.expect(output).toHaveText("2 false")
      }))

    it.effect("that comes while it saves is taken once the save succeeds", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "two")
        yield* play.click(button("Save"))
        yield* play.click(button("Load two"))
        yield* play.expect(output).toHaveText("1 true")
        yield* accept
        yield* play.expect(output).toHaveText("2 false")
        assert.deepStrictEqual(sent, [{ name: "two", revision: 1 }])
      }))

    it.effect("that says what an earlier save sent doesn't take the place of the next one", () =>
      Effect.gen(function*() {
        for (const start of ["one", ""]) {
          const play = yield* open(true, start)
          yield* play.type(name, "two")
          yield* play.click(button("Save"))
          yield* accept
          answer = Deferred.makeUnsafe()
          yield* play.type(name, "three")
          yield* play.click(button("Save"))
          yield* play.click(button("Load two, same revision"))
          yield* accept
          yield* play.expect(name).toHaveValue("three")
        }
      }))

    it.effect("from before a save doesn't take the place of what was saved", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "mine")
        yield* play.click(button("Load two"))
        yield* play.click(button("Save"))
        yield* accept
        yield* play.expect(name).toHaveValue("mine")
        yield* play.type(name, "again")
        yield* play.click(button("Reset"))
        yield* play.expect(name).toHaveValue("mine")
      }))

    it.effect("leaves people their text when the save is refused as out of date", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "mine")
        yield* play.click(button("Save"))
        yield* play.click(button("Load two"))
        yield* refuse
        yield* play.expect(name).toHaveValue("mine")
        yield* play.expect(output).toHaveText("1 true")
        yield* play.expect(summary).toHaveText(/Out of date/)
        yield* play.click(button("Reset"))
        yield* play.expect(name).toHaveValue("two")
      }))

    it.effect("is taken when a form nobody changed is refused, and the reason stays", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Save"))
        yield* play.click(button("Load two"))
        yield* refuse
        yield* play.expect(name).toHaveValue("two")
        yield* play.expect(summary).toHaveText(/Out of date/)
      }))
  })

  const Crew = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString })) })

  class SaveCrew extends Command.Service<SaveCrew>()("SaveCrew", { success: Crew, error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.succeed({ people: [{ name: "ADA" }] }))
  }

  const CrewForm = OmegaForm.init().make("CrewForm", Crew, {
    omitUnfilledRows: "all",
    save: () => SaveCrew.make(),
    followInitial: (crew) => crew
  })

  const CrewPage = Html.component({ name: "CrewPage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      CrewForm.Form(h, {
        props: { initial: { people: [{ name: "ada" }] } },
        view: ({ array, isDirty, root, submit }) => {
          const people = array("people")
          return root(h.form).children(
            people.rows.map((row) => row.root(h.div).children(CrewForm.Input(h, `${row.path}.name`))),
            people.add(h.button).children("Add"),
            h.output(`${people.rows.length} ${isDirty}`),
            submit(h.button).children("Save")
          )
        }
      })
  })

  layer(Layer.mergeAll(TestHost.layer(), SaveCrew.layer), { buildPerTest: true })("with omitUnfilledRows", (it) => {
    it.effect("the answer is taken once the empty row is gone", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(CrewPage, {})
        yield* play.click(button("Add"))
        yield* play.expect(output).toHaveText("2 true")
        yield* play.click(button("Save"))
        yield* play.expect(name).toHaveValue("ADA")
        yield* play.expect(output).toHaveText("1 false")
      }))
  })
}
