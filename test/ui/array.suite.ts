import { assert, layer, vi } from "@effect/vitest"
import { Effect, Layer, Match, Schema } from "effect"
import { Command, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
  type Message = typeof Emitted.Type

  const pageOf = <R>(draw: (h: Html.H<Message>) => View.Content<Message, R>) =>
    Html.component({ name: "Page", model: Schema.Null, message: Emitted, events: Emitted }).make({
      init: () => null,
      update: ($, message) => $.emit(message),
      view: draw
    })

  const sent = ({ value }: { readonly value: unknown }) => Emitted.Sent({ value })

  const Clicked = UiSchema.TaggedEnum({ Clicked: {} })
  const Counter = Html.component({
    name: "Counter",
    props: Schema.Struct({ path: Schema.String }),
    model: Schema.Number,
    message: Clicked
  }).make({
    init: () => 0,
    update: ($) => $.model + 1,
    view: (h, clicks) => h.button.attr("aria-label", h.props.path).on("click", Clicked.Clicked()).children(String(clicks))
  })
  const counter = OmegaForm.renderer<string>((h, f) => f.wrap(Counter(h, { props: { path: f.path } })))

  const form = OmegaForm.init({ inputs: { counter } })

  const Pet = Schema.Union([
    Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
    Schema.TaggedStruct("Dog", { breed: Schema.NonEmptyString })
  ])
  const Person = Schema.Struct({
    name: Schema.NonEmptyString,
    note: Schema.String,
    age: Schema.NullOr(Schema.Finite),
    phones: Schema.Array(Schema.Struct({ number: Schema.String })),
    pet: Schema.NullOr(Pet)
  })
  type Person = typeof Person.Encoded
  const person = (name: string, rest: Partial<Person> = {}): Person => ({
    name,
    note: "",
    age: null,
    phones: [],
    pet: null,
    ...rest
  })
  const people = (...names: ReadonlyArray<string>) => names.map((name) => person(name))

  const Team = form.make("TeamForm", Schema.Struct({ people: Schema.Array(Person) }))

  const teamPage = (initial: ReadonlyArray<Person>, { titled = true } = {}) =>
    pageOf((h) =>
      Team.Form(h, {
        props: { initial: { people: initial } },
        onEmit: { Submitted: sent },
        view: ({ array, reset, root, submit, tag }) => {
          const people = array("people")
          return root(h.form).children(
            people.rows.map((row) => {
              const phones = array(`${row.path}.phones`)
              return row.root(h.fieldset).children(
                titled ? row.title(h.legend).children(`Person ${row.index + 1}`) : null,
                Team.Input(h, `${row.path}.name`),
                Team.Input(h, `${row.path}.note`, { kind: "counter" }),
                Team.Input(h, `${row.path}.age`),
                Match.value(tag(`${row.path}.pet`)).pipe(
                  Match.tag("Cat", () => Team.Input(h, `${row.path}.pet.lives`)),
                  Match.tag("Dog", () => Team.Input(h, `${row.path}.pet.breed`)),
                  Match.when(null, () => null),
                  Match.exhaustive
                ),
                phones.rows.map((phone) =>
                  phone.root(h.div).children(
                    phone.title(h.h3).children(`Phone ${phone.index + 1}`),
                    Team.Input(h, `${phone.path}.number`, { kind: "counter" }),
                    phone.remove(h.button).children("Remove")
                  )
                ),
                phones.add(h.button).children("Add phone"),
                row.remove(h.button).children("Remove")
              )
            }),
            people.error(h.p),
            people.add(h.button).children("Add another person"),
            reset(h.button).children("Reset"),
            submit(h.button).children("Save")
          )
        }
      })
    )

  const named = (name: string) => HtmlLocator.role("textbox").pipe(Locator.and(Locator.attr("name", name)))
  const button = (name: string) => HtmlLocator.role("button", { name })
  const group = (name: string) => HtmlLocator.role("group", { name })
  const mark = (value: string) => Locator.attr("data-omega-form", value)
  const errorIn = (id: string) => mark("error").pipe(Locator.inside(Locator.attr("id", id)))
  const [save, add] = [button("Save"), button("Add another person")] as const

  const controls = new Map<string, number>()
  const Counting = Renderer.slowPhases({
    view: -1,
    onSlow: (slow) => {
      if (slow.phase === "view") controls.set(slow.component, (controls.get(slow.component) ?? 0) + 1)
    }
  })

  class Wait extends Command.Service<Wait>()("Wait", { success: Schema.Void, error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.never)
  }

  layer(Layer.mergeAll(TestHost.layer(), Counting, Wait.layer), { buildPerTest: true })("rows", (it) => {
    const quiet = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.suspend(() => {
        const warn = vi.spyOn(console, "warn")
        return effect.pipe(
          Effect.tap(() => Effect.sync(() => assert.strictEqual(warn.mock.calls.length, 0))),
          Effect.ensuring(Effect.sync(() => warn.mockRestore()))
        )
      })

    it.effect("are added, filled in and submitted", () =>
      quiet(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(teamPage([]), {})
        yield* play.click(add)
        yield* play.click(add)
        yield* play.type(named("people.0.name"), "Ada")
        yield* play.type(named("people.1.name"), "Bob")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { people: people("Ada", "Bob") } })])
      })))

    it.effect("are named by their title, and so is the button that takes them out", () =>
      quiet(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(teamPage(people("Ada", "Bob")), {})
        yield* play.expect(group("Person 1")).toExist()
        yield* play.click(button("Remove Person 1"))
        yield* play.expect(named("people.0.name")).toHaveValue("Bob")
        yield* play.expect(named("people.1.name")).toBeAbsent()
        const untitled = yield* HtmlPlay.make(teamPage(people("Ada"), { titled: false }), {})
        yield* untitled.expect(button("Remove")).toExist()
      })))

    it.effect("keep the state of their renderers when an earlier one goes, nested ones too", () =>
      quiet(Effect.gen(function*() {
        const phones = [{ number: "1" }, { number: "2" }]
        const play = yield* HtmlPlay.make(teamPage([person("Ada"), person("Bob", { phones })]), {})
        yield* play.click(button("people.1.note"))
        yield* play.click(button("people.1.phones.1.number"))
        yield* play.click(button("Remove Person 1"))
        yield* play.expect(button("people.0.note")).toHaveText("1")
        yield* play.click(button("Remove Phone 1"))
        yield* play.expect(button("people.0.phones.0.number")).toHaveText("1")
      })))

    it.effect("write to the right place after an earlier one goes", () =>
      quiet(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(teamPage(people("Ada", "Bob", "Cy")), {})
        yield* play.click(button("Remove Person 1"))
        yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveCount(2)
        yield* play.type(named("people.0.name"), "Bea")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { people: people("Bea", "Cy") } })])
      })))

    it.effect("keep unfinished text when another one goes", () =>
      quiet(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(teamPage(people("Ada", "Bob")), {})
        yield* play.type(named("people.1.age"), "1,")
        yield* play.click(button("Remove Person 1"))
        yield* play.expect(named("people.0.age")).toHaveValue("1,")
      })))

    it.effect("keep the branch of their union when another one goes", () =>
      quiet(Effect.gen(function*() {
        const initial = [
          person("Ada", { pet: { _tag: "Cat", lives: 9 } }),
          person("Bob", { pet: { _tag: "Dog", breed: "Pug" } })
        ]
        const play = yield* HtmlPlay.make(teamPage(initial), {})
        yield* play.click(button("Remove Person 1"))
        yield* play.expect(named("people.0.pet.breed")).toHaveValue("Pug")
        yield* play.expect(named("people.0.pet.lives")).toBeAbsent()
      })))

    it.effect("draw one control on an edit", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(teamPage(people("Ada", "Bob", "Cy")), {})
        controls.clear()
        yield* play.type(named("people.1.age"), "4")
        assert.strictEqual(controls.get("OmegaFormControl"), 1)
      }))

    it.effect("start from a list that is null, missing or can't be empty", () =>
      quiet(Effect.gen(function*() {
        const Lists = form.make(
          "ListsForm",
          Schema.Struct({
            maybe: Schema.NullOr(Schema.Array(Schema.String)),
            some: Schema.NonEmptyArray(Schema.NonEmptyString)
          })
        )
        const play = yield* HtmlPlay.make(
          pageOf((h) =>
            Lists.Form(h, {
              view: ({ array, root, submit }) => {
                const [maybe, some] = [array("maybe"), array("some")]
                return root(h.form).children(
                  maybe.rows.map((row) => row.root(h.div).children(Lists.Input(h, row.path))),
                  maybe.add(h.button).children("Add maybe"),
                  some.rows.map((row) => row.root(h.div).children(Lists.Input(h, row.path))),
                  some.error(h.p),
                  some.add(h.button).children("Add some"),
                  submit(h.button).children("Save")
                )
              }
            })
          ),
          {}
        )
        yield* play.click(save)
        yield* play.expect(mark("error")).toHaveText("Add at least 1")
        yield* play.click(button("Add maybe"))
        yield* play.click(button("Add some"))
        yield* play.expect(named("maybe.0")).toExist()
        yield* play.expect(named("some.0")).toExist()
        yield* play.expect(mark("error").pipe(Locator.and(Locator.not(Locator.text("", { exact: true }))))).toBeAbsent()
      })))

    it.effect("ignore what comes from one that is gone", () =>
      quiet(Effect.gen(function*() {
        let kept: `people.${number}` | undefined
        const play = yield* HtmlPlay.make(
          pageOf((h) =>
            Team.Form(h, {
              props: { initial: { people: people("Ada", "Bob") } },
              view: ({ array, field, root, tag, values }) => {
                const { rows } = array("people")
                kept ??= rows[0]?.path
                const gone = array(`${kept ?? "people.0"}.phones`)
                const name = field(`${kept ?? "people.0"}.name`)
                return root(h.form).children(
                  h.div.attr("id", "kept").children(Team.Input(h, `${kept ?? "people.0"}.name`)),
                  name.input(h.input.attr("aria-label", "By hand")),
                  gone.add(h.button).children("Add phone"),
                  h.p.attr("id", "gone").children(`${gone.rows.length} ${JSON.stringify(tag(`${kept ?? "people.0"}.pet`))}`),
                  rows.map((row) => row.root(h.div).children(row.remove(h.button).children(`Remove ${row.index}`))),
                  h.output(JSON.stringify(values.people?.map((row) => row?.name)))
                )
              }
            })
          ),
          {}
        )
        yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveValue("Ada")
        yield* play.click(button("Remove 0"))
        yield* play.expect(Locator.attr("id", "kept")).toHaveText("")
        yield* play.type(HtmlLocator.role("textbox", { name: "By hand" }), "x")
        yield* play.click(button("Add phone"))
        yield* play.expect(HtmlLocator.role("status")).toHaveText("[\"Bob\"]")
        yield* play.expect(Locator.attr("id", "gone")).toHaveText("0 null")
      })))

    it.effect("say how many are missing, and a list drawn whole how many to choose", () =>
      quiet(Effect.gen(function*() {
        const Few = Schema.Struct({
          tags: Schema.Array(Schema.String).check(Schema.isMinLength(2)),
          sizes: Schema.Array(Schema.Literals(["S", "M"])).check(Schema.isMinLength(2))
        })
        const FewForm = form.make("FewForm", Few)
        const drawn = (whole: boolean) =>
          pageOf((h) =>
            FewForm.Form(h, {
              view: ({ array, root, submit }) => {
                const sizes = array("sizes")
                const tags = array("tags")
                return root(h.form).children(
                  whole
                    ? FewForm.Input(h, "tags", { kind: "checkboxes", options: [{ value: "a", label: "A" }] })
                    : h.div.attr("id", "tags").children(tags.error(h.p)),
                  tags.add(h.button).children("Add tag"),
                  h.div.attr("id", "sizes").children(sizes.error(h.p)),
                  submit(h.button).children("Save")
                )
              }
            })
          )
        const rows = yield* HtmlPlay.make(drawn(false), {})
        yield* rows.expect(mark("error")).toBeAbsent()
        yield* rows.expect(button("Add tag")).toHaveAttribute("aria-describedby", false)
        yield* rows.click(save)
        yield* rows.expect(mark("error")).toHaveCount(2)
        yield* rows.expect(errorIn("tags")).toHaveText("Add at least 2")
        yield* rows.expect(errorIn("sizes")).toHaveText("Add at least 2")
        const id = rows.root.query(errorIn("tags"))?.attrs?.["id"] ?? assert.fail("no id")
        yield* rows.expect(button("Add tag")).toHaveAttribute("aria-describedby", id)

        const whole = yield* HtmlPlay.make(drawn(true), {})
        yield* whole.click(save)
        yield* whole.expect(mark("error").pipe(Locator.inside(mark("field")))).toHaveText("Choose at least 2")
        yield* whole.expect(errorIn("sizes")).toHaveText("Add at least 2")
      })))

    it.effect("can't come or go while the form saves", () =>
      quiet(Effect.gen(function*() {
        const Saving = form.make("SavingForm", Schema.Struct({ tags: Schema.Array(Schema.String) }), {
          save: () => Wait.make()
        })
        const play = yield* HtmlPlay.make(
          pageOf((h) =>
            Saving.Form(h, {
              props: { initial: { tags: ["a"] } },
              view: ({ array, root, submit }) => {
                const tags = array("tags")
                return root(h.form).children(
                  tags.rows.map((row) => row.root(h.div).children(row.remove(h.button).children("Remove"))),
                  tags.add(h.button).children("Add"),
                  submit(h.button).children("Save")
                )
              }
            })
          ),
          {}
        )
        yield* play.expect(button("Add")).toHaveAttribute("disabled", false)
        yield* play.click(save)
        yield* play.expect(button("Add")).toBeDisabled()
        yield* play.expect(button("Remove")).toBeDisabled()
      })))

    it.effect("take paths written by hand", () =>
      quiet(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf((h) =>
            Team.Form(h, {
              props: { initial: { people: people("Ada") } },
              view: ({ field, root, values }) => {
                const name = field("people.0.name")
                return root(h.form).children(
                  Team.Input(h, "people.0.name", { label: "Input" }),
                  name.input(h.input.attr("aria-label", "Field")),
                  h.output(String(values.people?.[0]?.name))
                )
              }
            })
          ),
          {}
        )
        for (const [label, text] of [["Input", "x"], ["Field", "y"]] as const) {
          yield* play.type(HtmlLocator.role("textbox", { name: label }), text)
          yield* play.expect(HtmlLocator.role("status")).toHaveText(text)
        }
      })))

    it.effect("take the classes of their marks, or the element's own", () =>
      quiet(Effect.gen(function*() {
        const marks = ["row", "row-title", "row-remove", "row-add"] as const
        const Styled = OmegaForm.init({
          classes: { row: "c-row", "row-title": "c-row-title", "row-remove": "c-row-remove", "row-add": "c-row-add" }
        }).make("StyledForm", Schema.Struct({ tags: Schema.Array(Schema.String) }))
        const styled = (own: string | undefined) =>
          pageOf((h) =>
            Styled.Form(h, {
              props: { initial: { tags: ["a"] } },
              view: ({ array, root }) => {
                const tags = array("tags")
                return root(h.form).children(
                  tags.rows.map((row) =>
                    row.root(h.div.attr("class", own)).children(
                      row.title(h.h3.attr("class", own)).children("Tag"),
                      row.remove(h.button.attr("class", own)).children("Remove")
                    )
                  ),
                  tags.add(h.button.attr("class", own)).children("Add")
                )
              }
            })
          )
        const shared = yield* HtmlPlay.make(styled(undefined), {})
        const own = yield* HtmlPlay.make(styled("mine"), {})
        for (const name of marks) {
          yield* shared.expect(mark(name)).toHaveAttribute("class", `c-${name}`)
          yield* own.expect(mark(name)).toHaveAttribute("class", "mine")
        }
      })))
  })
}
