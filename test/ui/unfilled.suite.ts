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
  const Team = Schema.Struct({
    teams: Schema.Array(Schema.Struct({
      title: Schema.NonEmptyString,
      news: Schema.Boolean,
      people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString }))
    })).check(Schema.isMinLength(1))
  })

  class SaveTeam extends Command.Service<SaveTeam>()("SaveTeam", {
    args: { team: Schema.toType(Team) },
    success: Schema.toType(Team),
    error: OmegaForm.Rejected
  }) {
    static readonly layer = this.toLayer(({ team }) =>
      team.teams[0]?.title === "Taken"
        ? Effect.fail(new OmegaForm.Rejected({ errors: [{ path: "teams.0.title", message: "Choose another" }] }))
        : Effect.succeed(team)
    )
  }

  const TeamForm = OmegaForm.make("TeamForm", Team, {
    omitUnfilledRows: "all",
    save: (team) => SaveTeam.make({ team })
  })
  const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })

  const Page = Html.component({
    name: "Page",
    props: Schema.Struct({
      initial: Schema.optional(Schema.Unknown),
      from: Schema.optional(Schema.declare((_): _ is OmegaForm.Posted => true))
    }),
    model: Schema.Null,
    message: Emitted,
    events: Emitted
  }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      TeamForm.Form(h, {
        props: { initial: h.props.initial as never, from: h.props.from },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(
            TeamForm.AutoGen(h, { omit: ["teams.news"] }),
            TeamForm.Errors(h),
            submit(h.button).children("Save")
          )
      })
  })

  const Hidden = Schema.Struct({
    title: Schema.String,
    people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString }))
  })
  const HiddenForm = OmegaForm.make("HiddenForm", Hidden, { omitUnfilledRows: "all" })
  const HiddenPage = Html.component({ name: "HiddenPage", model: Schema.Null, message: Emitted, events: Emitted }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      HiddenForm.Form(h, {
        props: { initial: { title: "A", people: [{}] } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(HiddenForm.AutoGen(h, { omit: ["people"] }), submit(h.button).children("Save"))
      })
  })

  const Plain = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString })) })
  const PlainForm = OmegaForm.make("PlainForm", Plain, { omitUnfilledRows: "all" })
  const PlainPage = Html.component({
    name: "PlainPage",
    props: Schema.Struct({ from: Schema.declare((_): _ is OmegaForm.Posted => true) }),
    model: Schema.Null,
    message: Emitted,
    events: Emitted
  }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      PlainForm.Form(h, {
        props: { from: h.props.from },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(PlainForm.AutoGen(h), PlainForm.Errors(h), submit(h.button).children("Save"))
      })
  })

  const kinds = { current: "guest" }
  const Kind = Schema.String.pipe(Schema.withConstructorDefault(Effect.sync(() => kinds.current)))
  const Party = Schema.Struct({
    title: Schema.NonEmptyString,
    people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, kind: Kind }))
  })
  const GuestForm = OmegaForm.make("GuestForm", Party, { omitUnfilledRows: "all" })
  const GuestPage = Html.component({
    name: "GuestPage",
    props: Schema.Struct({ initial: Schema.optional(Schema.Unknown) }),
    model: Schema.Null,
    message: Emitted,
    events: Emitted
  }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      GuestForm.Form(h, {
        props: { initial: h.props.initial ?? { people: [{}, { name: "Ada" }] } },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) => root(h.form).children(GuestForm.AutoGen(h), submit(h.button).children("Save"))
      })
  })

  const save = HtmlLocator.role("button", { name: "Save" })
  const named = (name: string) => HtmlLocator.role("textbox").pipe(Locator.and(Locator.attr("name", name)))

  layer(Layer.mergeAll(TestHost.layer(), SaveTeam.layer), { buildPerTest: true })("rows nobody filled in", (it) => {
    it.effect("leave the page when the form is saved, with the rows inside them", () =>
      Effect.gen(function*() {
        const initial = { teams: [{ people: [{}] }, { title: "A", news: true, people: [{}, { name: "Ada" }] }] }
        const play = yield* HtmlPlay.make(Page, { initial })
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [
          Emitted.Sent({ value: { teams: [{ title: "A", news: true, people: [{ name: "Ada" }] }] } })
        ])
        yield* play.expect(named("teams.0.title")).toHaveValue("A")
        yield* play.expect(named("teams.0.people.0.name")).toHaveValue("Ada")
        yield* play.expect(named("teams.0.people.1.name")).toBeAbsent()
        yield* play.expect(named("teams.1.title")).toBeAbsent()
      }))

    it.effect("stay while something else is wrong", () =>
      Effect.gen(function*() {
        const initial = { teams: [{ people: [] }, { news: true, people: [{ name: "Ada" }] }] }
        const play = yield* HtmlPlay.make(Page, { initial })
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(named("teams.0.title")).toExist()
        yield* play.expect(HtmlLocator.role("link", { name: "Title (row 2)" })).toExist()
        yield* play.expect(HtmlLocator.role("link", { name: "Title (row 1)" })).toBeAbsent()
      }))

    it.effect("are gone when the server refuses, so its error is on the right row", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Page, { initial: { teams: [{ people: [] }, { title: "Taken", news: true, people: [] }] } })
        yield* play.click(save)
        yield* play.expect(named("teams.0.title")).toHaveValue("Taken")
        yield* play.expect(HtmlLocator.role("link", { name: "Title (row 1)" })).toExist()
      }))

    it.effect("stay without JavaScript, and an error of the server finds its row", () =>
      Effect.gen(function*() {
        const entries = [["teams.0.title", ""], ["teams.1.title", "Taken"], ["teams.1.news", "true"]] as const
        const { state } = OmegaForm.read(TeamForm, entries)
        const from = { ...state, rejected: [{ path: "teams.0.title", message: "Choose another" }] }
        const play = yield* HtmlPlay.make(Page, { from })
        yield* play.expect(named("teams.0.title")).toHaveValue("")
        yield* play.expect(named("teams.1.title")).toHaveValue("Taken")
        yield* play.expect(HtmlLocator.role("link", { name: "Title (row 2)" })).toExist()
      }))

    it.effect("leave a list nobody draws empty, and the form can be saved again", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(HiddenPage, {})
        yield* play.click(save)
        yield* play.click(save)
        const sent = Emitted.Sent({ value: { title: "A", people: [] } })
        assert.deepStrictEqual(play.root.emitted, [sent, sent])
      }))

    it.effect("take the errors of the last refusal with them", () =>
      Effect.gen(function*() {
        const entries = [["people.0.name", ""], ["people.1.name", "Ada"], ["people.2.name", "Bob"]] as const
        const { state } = OmegaForm.read(PlainForm, entries)
        const from = { ...state, rejected: [{ path: "people.0.name", message: "Taken" }] }
        const play = yield* HtmlPlay.make(PlainPage, { from })
        yield* play.expect(HtmlLocator.role("link", { name: "Name (row 2)" })).toExist()
        yield* play.click(save)
        yield* play.expect(named("people.1.name")).toHaveValue("Bob")
        yield* play.expect(HtmlLocator.role("link", { name: "Name (row 2)" })).toBeAbsent()
      }))

    it.effect("are the ones the form would add when it is saved, also if a default has changed", () =>
      Effect.gen(function*() {
        kinds.current = "guest"
        const play = yield* HtmlPlay.make(GuestPage, {})
        yield* play.click(save)
        yield* play.type(named("title"), "Party")
        kinds.current = "member"
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(named("people.0.name")).toHaveValue("")
        kinds.current = "guest"
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [
          Emitted.Sent({ value: { title: "Party", people: [{ name: "Ada", kind: "guest" }] } })
        ])
        yield* play.expect(named("people.0.name")).toHaveValue("Ada")
        yield* play.expect(named("people.1.name")).toBeAbsent()
      }))

    it.effect("are looked for again in the next form with the same initial values", () =>
      Effect.gen(function*() {
        const initial = { title: "Party", people: [{ name: "", kind: "guest" }] }
        const sentWith = (kind: string) =>
          Effect.gen(function*() {
            kinds.current = kind
            const play = yield* HtmlPlay.make(GuestPage, { initial })
            yield* play.click(save)
            return play.root.emitted
          })
        const sent = [Emitted.Sent({ value: { title: "Party", people: [] } })]
        assert.deepStrictEqual(yield* sentWith("guest"), sent)
        assert.deepStrictEqual(yield* sentWith("member"), [])
        assert.deepStrictEqual(yield* sentWith("guest"), sent)
      }))
  })
}
