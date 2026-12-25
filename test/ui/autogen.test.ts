import { assert, layer, vi } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Command, type Component, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown }, Hit: { path: Schema.String } })
type Message = typeof Emitted.Type

const formOf = <T, E>(schema: Schema.Codec<T, E>, trans: OmegaForm.Messages = {}) =>
  OmegaForm.init({ inputs: { rating }, trans }).make("TeamForm", schema)
type FormOf<T, E> = ReturnType<typeof formOf<T, E>>
type Drawn<T, E> = View.Content<Message, Component.Shared.Of<FormOf<T, E>["Form"]>>

const pageOf = <T, E>(
  schema: Schema.Codec<T, E>,
  draw: (h: Html.H<Message>, form: FormOf<T, E>) => Drawn<T, E> | ReadonlyArray<Drawn<T, E>>,
  { initial, trans }: { readonly initial?: unknown; readonly trans?: OmegaForm.Messages } = {}
) => {
  const made = formOf(schema, trans)
  const { Errors, Form, Status } = made
  return Html.component({ name: "Page", model: Schema.Null, message: Emitted, events: Emitted }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      Form(h, {
        // SAFETY: each test gives the `initial` of its own schema.
        props: { initial: initial as never },
        onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
        view: ({ root, submit }) =>
          root(h.form).children(
            h.div.attr("id", "drawn").children(draw(h, made)),
            Errors(h),
            Status(h),
            submit(h.button).children("Save")
          )
      })
  })
}

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const named = (name: string) => Locator.tag("input").pipe(Locator.and(Locator.attr("name", name)))
const button = (name: string) => HtmlLocator.role("button", { name })
const group = (name: string) => HtmlLocator.role("group", { name })
const radios = (name: string) => HtmlLocator.role("radiogroup", { name })
const radio = (name: string) => HtmlLocator.role("radio", { name })
const link = (name: string) => HtmlLocator.role("link", { name })
const mark = (value: string) => Locator.attr("data-omega-form", value)
const [save, summary, status] = [button("Save"), HtmlLocator.role("alert"), HtmlLocator.role("status")] as const

interface Playing {
  readonly root: { readonly query: (locator: Locator.Locator) => Locator.Node | undefined }
}
const names = ({ root }: Playing) => {
  const drawn = root.query(Locator.attr("id", "drawn"))
  return drawn === undefined ? [] : Locator.elements(drawn).flatMap(({ attrs }) => attrs?.["name"] ?? [])
}

const Flat = Schema.Struct({ string: Schema.String, number: Schema.Finite })
const Three = Schema.Struct({ string: Schema.String, number: Schema.Finite, boolean: Schema.Boolean })
const Address = Schema.Struct({
  street: Schema.NonEmptyString,
  geo: Schema.Struct({ lat: Schema.Finite }),
  zip: Schema.NonEmptyString
})
const Person = Schema.Struct({ name: Schema.NonEmptyString }).annotate({ title: "Person" })
const People = Schema.Struct({ people: Schema.Array(Person) })
const Untitled = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString })) })
const people = (...given: ReadonlyArray<string>) => ({ people: given.map((name) => ({ name })) })

const Home = Schema.Struct({ street: Schema.NonEmptyString, city: Schema.NonEmptyString })
const Addressed = Schema.Struct({ address: Schema.NullOr(Home) })
const home = { street: "Via Roma", city: "Turin" }

class Wait extends Command.Service<Wait>()("Wait", { success: Schema.Void, error: OmegaForm.Rejected }) {
  static readonly layer = this.toLayer(() => Effect.never)
}

const Pet = Schema.Union([
  Schema.TaggedStruct("Cat", { lives: Schema.Finite }),
  Schema.TaggedStruct("Dog", { breed: Schema.NonEmptyString })
])
const cat = { _tag: "Cat", lives: 9 }
const dog = { _tag: "Dog", breed: "Pug" }

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const
const hundred = digits.flatMap((ten) => digits.map((one) => `f${ten}${one}` as const))
// SAFETY: the record has exactly the 100 names, each a text field.
const Hundred = Schema.Struct(
  Object.fromEntries(hundred.map((name) => [name, Schema.NonEmptyString])) as Record<
    `f${Digit}${Digit}`,
    typeof Schema.NonEmptyString
  >
)

const views = new Map<string, number>()
const Counting = Renderer.slowPhases({
  view: -1,
  onSlow: (slow) => {
    if (slow.phase === "view") views.set(slow.component, (views.get(slow.component) ?? 0) + 1)
  }
})

layer(Layer.mergeAll(TestHost.layer(), Counting, Wait.layer), { buildPerTest: true })("AutoGen", (it) => {
  const warnings = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.suspend(() => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
      return effect.pipe(
        Effect.map(() => warn.mock.calls.map(([text]: ReadonlyArray<unknown>) => text)),
        Effect.ensuring(Effect.sync(() => warn.mockRestore()))
      )
    })

  it.effect("draws an input for each field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(Flat, (h, { AutoGen }) => AutoGen(h)), {})
      assert.deepStrictEqual(names(play), ["string", "number"])
      yield* play.expect(textbox("String (optional)")).toHaveAttribute("name", "string")
      yield* play.expect(textbox("Number")).toHaveAttribute("name", "number")
    }))

  it.effect("picks, omits and orders", () =>
    Effect.gen(function*() {
      const picked = yield* HtmlPlay.make(pageOf(Three, (h, { AutoGen }) => AutoGen(h, { pick: ["string"] })), {})
      assert.deepStrictEqual(names(picked), ["string"])
      const omitted = yield* HtmlPlay.make(
        pageOf(Three, (h, { AutoGen }) => AutoGen(h, { omit: ["number", "boolean"] })),
        {}
      )
      assert.deepStrictEqual(names(omitted), ["string"])
      const ordered = yield* HtmlPlay.make(
        pageOf(Three, (h, { AutoGen }) => AutoGen(h, { order: ["boolean", "number", "string"] })),
        {}
      )
      assert.deepStrictEqual(names(ordered), ["boolean", "number", "string"])
    }))

  it.effect("labels a field from labelMap, a translation, its title or its name, in this order", () =>
    Effect.gen(function*() {
      const titled = Schema.NonEmptyString.annotate({ title: "From the title" })
      const Labels = Schema.Struct({
        a: titled,
        b: titled,
        c: titled,
        lastName: Schema.NonEmptyString,
        billingAddress: Schema.Struct({ city: Schema.NonEmptyString })
      })
      const play = yield* HtmlPlay.make(
        pageOf(Labels, (h, { AutoGen }) => AutoGen(h, { labelMap: { a: "From the map" } }), {
          trans: { "general.fields.a": "Translated a", "general.fields.b": "Translated b" }
        }),
        {}
      )
      yield* play.expect(textbox("From the map")).toHaveAttribute("name", "a")
      yield* play.expect(textbox("Translated b")).toHaveAttribute("name", "b")
      yield* play.expect(textbox("From the title")).toHaveAttribute("name", "c")
      yield* play.expect(textbox("Last name")).toHaveAttribute("name", "lastName")
      yield* play.expect(group("Billing address")).toExist()
      yield* play.expect(mark("section-title")).toHaveText("Billing address")
    }))

  it.effect("labels a section and a list from labelMap", () =>
    Effect.gen(function*() {
      const Both = Schema.Struct({ address: Address, links: Schema.Array(Schema.String) })
      const play = yield* HtmlPlay.make(
        pageOf(Both, (h, { AutoGen }) => AutoGen(h, { labelMap: { address: "Home", links: "Sites" } })),
        {}
      )
      yield* play.expect(group("Home")).toExist()
      yield* play.expect(mark("list-title")).toHaveText("Sites")
      yield* play.click(button("Add another Sites"))
      yield* play.expect(textbox("Sites 1 (optional)")).toExist()
    }))

  it.effect("draws a nested struct after the section that holds it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(Schema.Struct({ address: Address }), (h, { AutoGen }) => AutoGen(h)),
        {}
      )
      yield* play.expect(group("Address")).toExist()
      yield* play.expect(group("Geo")).toExist()
      yield* play.expect(Locator.inside(group("Address"), group("Geo"))).toBeAbsent()
      assert.deepStrictEqual(names(play), ["address.street", "address.zip", "address.geo.lat"])
    }))

  it.effect("titles a list and its rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(People, (h, { AutoGen }) => AutoGen(h), { initial: people("Ada") }), {})
      yield* play.expect(mark("list-title")).toHaveText("People")
      yield* play.expect(button("Add another People")).toHaveText("Add another")
      yield* play.expect(group("Person 1")).toExist()
      yield* play.expect(button("Remove Person 1")).toHaveText("Remove")
      const untitled = yield* HtmlPlay.make(
        pageOf(Untitled, (h, { AutoGen }) => AutoGen(h), { initial: people("Ada") }),
        {}
      )
      yield* untitled.expect(group("People 1")).toExist()
      const translated = yield* HtmlPlay.make(
        pageOf(Untitled, (h, { AutoGen }) => AutoGen(h), {
          initial: people("Ada"),
          trans: { "general.fields.people": "Persone" }
        }),
        {}
      )
      yield* translated.expect(group("Persone 1")).toExist()
    }))

  it.effect("adds rows and takes them out", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(People, (h, { AutoGen }) => AutoGen(h)), {})
      yield* play.click(button("Add another People"))
      yield* play.click(button("Add another People"))
      yield* play.type(named("people.0.name"), "Ada")
      yield* play.type(named("people.1.name"), "Bob")
      yield* play.click(button("Remove Person 1"))
      yield* play.expect(status).toHaveText("Row 1 removed, 1 left")
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: people("Bob") })])
    }))

  it.effect("names the input of a plain row after the row", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(Schema.Struct({ links: Schema.Array(Schema.NonEmptyString) }), (h, { AutoGen }) => AutoGen(h), {
          initial: { links: [""] }
        }),
        {}
      )
      yield* play.expect(textbox("Links 1")).toHaveAttribute("name", "links.0")
      yield* play.expect(mark("row-title")).toHaveAttribute("hidden", "")
      yield* play.expect(button("Remove Links 1")).toExist()
      yield* play.click(save)
      yield* play.expect(link("Links 1")).toExist()
      yield* play.expect(summary).toHaveText(/^(?!.*row 1)/)
    }))

  it.effect("tells apart in the summary the plain rows of nested lists", () =>
    Effect.gen(function*() {
      const Owners = Schema.Struct({
        owners: Schema.Array(Schema.Struct({ links: Schema.Array(Schema.NonEmptyString) }))
      })
      const play = yield* HtmlPlay.make(
        pageOf(Owners, (h, { AutoGen }) => AutoGen(h), { initial: { owners: [{ links: [""] }, { links: [""] }] } }),
        {}
      )
      yield* play.expect(textbox("Links 1")).toHaveCount(2)
      yield* play.click(save)
      yield* play.expect(link("Links 1 (row 1)")).toHaveCount(1)
      yield* play.expect(link("Links 1 (row 2)")).toHaveCount(1)
    }))

  it.effect("says that a list is too short, on the page and in the summary", () =>
    Effect.gen(function*() {
      const Two = Schema.Struct({ people: Schema.Array(Person).check(Schema.isMinLength(2)) })
      const play = yield* HtmlPlay.make(
        pageOf(Two, (h, { AutoGen }) => AutoGen(h, { labelMap: { people: "Team" } })),
        {}
      )
      yield* play.click(save)
      yield* play.expect(mark("error")).toHaveText("Add at least 2")
      const add = button("Add another Team")
      const id = play.root.query(add)?.attrs?.["id"] ?? assert.fail("no id")
      yield* play.expect(link("Team")).toHaveAttribute("href", `#${id}`)
      const drawn = play.root.query(mark("error").pipe(Locator.inside(Locator.attr("id", "drawn"))))
      const elements = Locator.elements(play.root.query(Locator.attr("id", "drawn")) ?? assert.fail("nothing drawn"))
      const order = elements.map(({ attrs }) => attrs?.["id"])
      assert.isBelow(order.indexOf(drawn?.attrs?.["id"]), order.indexOf(id))
    }))

  it.effect("keeps the row in the summary under a label of labelMap", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(People, (h, { AutoGen }) => AutoGen(h, { labelMap: { "people.name": "Full name" } }), {
          initial: people("Ada", "")
        }),
        {}
      )
      yield* play.expect(textbox("Full name")).toHaveCount(2)
      yield* play.click(save)
      yield* play.expect(link("Full name (row 2)")).toExist()
    }))

  it.effect("labels in the summary a field nobody drew as labelMap does, without a link", () =>
    Effect.gen(function*() {
      const Two = Schema.Struct({ people: Schema.Array(Person).check(Schema.isMinLength(2)), note: Schema.String })
      const play = yield* HtmlPlay.make(
        pageOf(Two, (h, { AutoGen }) => AutoGen(h, { omit: ["people"], labelMap: { people: "Team" } })),
        {}
      )
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(/Team Add at least 2/)
      yield* play.expect(link("Team")).toBeAbsent()
    }))

  const drawAll = <T, E>(schema: Schema.Codec<T, E>, initial?: unknown) =>
    HtmlPlay.make(pageOf(schema, (h, { AutoGen }) => AutoGen(h), { initial }), {})

  it.effect("saves null for an optional struct nobody added", () =>
    Effect.gen(function*() {
      const play = yield* drawAll(Addressed)
      yield* play.expect(button("Add Address")).toExist()
      yield* play.expect(group("Address")).toBeAbsent()
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: null } })])
    }))

  it.effect("asks for the fields of an optional struct once it is added", () =>
    Effect.gen(function*() {
      const play = yield* drawAll(Addressed)
      yield* play.click(button("Add Address"))
      yield* play.expect(button("Add Address")).toBeAbsent()
      yield* play.expect(group("Address")).toExist()
      yield* play.expect(mark("error")).toBeAbsent()
      yield* play.click(save)
      yield* play.expect(link("Street")).toExist()
      yield* play.expect(link("City")).toExist()
      yield* play.type(textbox("Street"), home.street)
      yield* play.type(textbox("City"), home.city)
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: home } })])
      yield* play.click(button("Remove Address"))
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted.at(-1), Emitted.Sent({ value: { address: null } }))
    }))

  it.effect("takes the errors of an optional struct away with it, and leaves the others", () =>
    Effect.gen(function*() {
      const play = yield* drawAll(Schema.Struct({ name: Schema.NonEmptyString, address: Schema.NullOr(Home) }))
      yield* play.click(button("Add Address"))
      yield* play.click(save)
      yield* play.expect(link("Street")).toExist()
      yield* play.click(button("Remove Address"))
      yield* play.expect(HtmlLocator.role("link")).toHaveCount(1)
      yield* play.expect(link("Name")).toExist()
      yield* play.click(button("Add Address"))
      yield* play.expect(HtmlLocator.role("link")).toHaveCount(1)
    }))

  it.effect("opens at once an optional struct that initial has", () =>
    Effect.gen(function*() {
      const play = yield* drawAll(Addressed, { address: { street: "x" } })
      yield* play.expect(textbox("Street")).toHaveValue("x")
      yield* play.expect(button("Remove Address")).toHaveText("Remove")
      yield* play.expect(button("Add Address")).toBeAbsent()
      yield* play.click(button("Remove Address"))
      yield* play.click(button("Add Address"))
      yield* play.expect(textbox("Street")).toHaveValue("")
    }))

  it.effect("leaves no key for a struct with an optional key that went", () =>
    Effect.gen(function*() {
      for (const address of [Schema.optionalKey(Home), Schema.optional(Home)]) {
        const play = yield* drawAll(Schema.Struct({ address }))
        yield* play.click(button("Add Address"))
        yield* play.expect(group("Address")).toExist()
        yield* play.click(button("Remove Address"))
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: {} })])
      }
    }))

  it.effect("draws what an optional struct holds only while it is there", () =>
    Effect.gen(function*() {
      const Nested = Schema.Struct({ address: Schema.NullOr(Address) })
      const play = yield* drawAll(Nested)
      yield* play.expect(group("Geo")).toBeAbsent()
      yield* play.click(button("Add Address"))
      yield* play.expect(group("Geo")).toExist()
      yield* play.expect(button("Remove Geo")).toBeAbsent()
      yield* play.click(button("Remove Address"))
      yield* play.expect(group("Geo")).toBeAbsent()
    }))

  it.effect("adds and removes an optional struct in its own row, after an earlier one goes", () =>
    Effect.gen(function*() {
      const play = yield* drawAll(
        Schema.Struct({ people: Schema.Array(Schema.Struct({ address: Schema.NullOr(Home) })) }),
        { people: [{ address: null }, { address: null }, { address: home }] }
      )
      const inRow = (row: number, name: string) => button(name).pipe(Locator.inside(group(`People ${row}`)))
      yield* play.click(button("Remove People 1"))
      yield* play.click(inRow(1, "Add Address"))
      yield* play.type(named("people.0.address.street"), "Via Po")
      yield* play.type(named("people.0.address.city"), "Rome")
      yield* play.click(inRow(2, "Remove Address"))
      yield* play.expect(inRow(2, "Add Address")).toExist()
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [
        Emitted.Sent({ value: { people: [{ address: { street: "Via Po", city: "Rome" } }, { address: null }] } })
      ])
    }))

  it.effect("disables the buttons of an optional struct while the form saves", () =>
    Effect.gen(function*() {
      const Saving = OmegaForm.init().make(
        "SavingForm",
        Schema.Struct({ billing: Schema.NullOr(Home), shipping: Schema.NullOr(Home) }),
        { save: () => Wait.make() }
      )
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Saving.Form(h, {
            props: { initial: { billing: home } },
            view: ({ root, submit }) => root(h.form).children(Saving.AutoGen(h), submit(h.button).children("Save"))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(button("Remove Billing")).toHaveAttribute("disabled", false)
      yield* play.expect(button("Add Shipping")).toHaveAttribute("disabled", false)
      yield* play.click(save)
      yield* play.expect(button("Remove Billing")).toBeDisabled()
      yield* play.expect(button("Add Shipping")).toBeDisabled()
    }))

  it.effect("starts anew an optional struct that comes back: nobody has written in it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(Addressed, (h, { AutoGen, Input }) =>
          AutoGen(h, { draw: { "address.street": (path) => Input(h, path, { validateOnBlur: true }) } })),
        {}
      )
      yield* play.click(button("Add Address"))
      yield* play.type(textbox("Street"), "x")
      yield* play.click(button("Remove Address"))
      yield* play.click(button("Add Address"))
      yield* play.focus(textbox("Street"))
      yield* play.blur(textbox("Street"))
      yield* play.expect(mark("error")).toBeAbsent()
    }))

  it.effect("labels the buttons of an optional struct from labelMap and trans", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(Addressed, (h, { AutoGen }) => AutoGen(h, { labelMap: { address: "Casa" } }), {
          trans: { "form.add_section": ({ label }) => `Aggiungi ${label}`, "form.remove_part": "Togli" }
        }),
        {}
      )
      yield* play.click(button("Aggiungi Casa"))
      yield* play.expect(button("Togli Casa")).toExist()
    }))

  it.effect("draws a union as radio buttons and the fields of its branch", () =>
    Effect.gen(function*() {
      const Owner = Schema.Struct({ pet: Schema.NullOr(Pet).annotate({ title: "Your pet" }) })
      const play = yield* HtmlPlay.make(pageOf(Owner, (h, { AutoGen }) => AutoGen(h)), {})
      yield* play.expect(radios("Your pet (optional)")).toExist()
      yield* play.click(radio("Dog"))
      yield* play.expect(textbox("Breed")).toExist()
      yield* play.click(button("Clear Your pet"))
      yield* play.expect(textbox("Breed")).toBeAbsent()
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { pet: null } })])
    }))

  it.effect("labels the radio buttons of a union from labelMap, by the tag or by the union", () =>
    Effect.gen(function*() {
      const Owner = Schema.Struct({ pet: Pet, other: Pet })
      const play = yield* HtmlPlay.make(
        pageOf(Owner, (h, { AutoGen }) => AutoGen(h, { labelMap: { "pet._tag": "Species", other: "Another" } })),
        {}
      )
      yield* play.expect(radios("Species")).toExist()
      yield* play.expect(radios("Another")).toExist()
    }))

  it.effect("draws a union at the root", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(Pet, (h, { AutoGen }) => AutoGen(h)), {})
      yield* play.expect(radios("Type")).toExist()
      const mapped = yield* HtmlPlay.make(
        pageOf(Pet, (h, { AutoGen }) => AutoGen(h, { labelMap: { _tag: "Kind" } })),
        {}
      )
      yield* mapped.expect(radios("Kind")).toExist()
    }))

  it.effect("draws a union as a row", () =>
    Effect.gen(function*() {
      const Stops = Schema.Struct({ stops: Schema.Array(Pet) })
      const initial = { stops: [cat, { _tag: "Dog", breed: "" }] }
      const play = yield* HtmlPlay.make(pageOf(Stops, (h, { AutoGen }) => AutoGen(h), { initial }), {})
      yield* play.expect(Locator.inside(group("Stops 2"), radios("Type"))).toExist()
      const translated = yield* HtmlPlay.make(
        pageOf(Stops, (h, { AutoGen }) => AutoGen(h), { initial, trans: { "general.fields.stops._tag": "Kind" } }),
        {}
      )
      yield* translated.expect(radios("Kind")).toHaveCount(2)
    }))

  it.effect("draws by hand the tag of a union, followed by its branch", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(
          Schema.Struct({ pet: Pet }),
          (h, { AutoGen, Input }) => AutoGen(h, { draw: { "pet._tag": (path) => Input(h, path, { kind: "select" }) } }),
          { initial: { pet: dog } }
        ),
        {}
      )
      yield* play.expect(Locator.tag("select")).toHaveAttribute("name", "pet._tag")
      yield* play.expect(radio("Dog")).toBeAbsent()
      assert.deepStrictEqual(names(play), ["pet._tag", "pet.breed"])
    }))

  it.effect("draws one field by hand, and the others by itself", () =>
    Effect.gen(function*() {
      const Review = Schema.Struct({ title: Schema.String, score: Schema.Finite, note: Schema.String })
      const play = yield* HtmlPlay.make(
        pageOf(Review, (h, { AutoGen, Input }) =>
          AutoGen(h, { draw: { score: (path) => Input(h, path, { kind: "rating" }) } })),
        {}
      )
      yield* play.click(radio("3 stars"))
      yield* play.expect(radio("3 stars")).toBeChecked()
      yield* play.expect(named("title")).toExist()
      yield* play.expect(named("note")).toExist()
    }))

  it.effect("keeps a field drawn by hand on its own row, with the messages of the page", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(
          People,
          (h, { AutoGen, Input }) =>
            AutoGen(h, {
              draw: {
                "people.name": (path) => [
                  Input(h, path),
                  h.button.attr("type", "button").on("click", Emitted.Hit({ path })).children("Hit")
                ]
              }
            }),
          { initial: people("Ada", "Bob") }
        ),
        {}
      )
      yield* play.click(button("Remove Person 1"))
      yield* play.type(textbox("Name"), "Bea")
      yield* play.click(button("Hit"))
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [
        Emitted.Hit({ path: "people.#1.name" }),
        Emitted.Sent({ value: people("Bea") })
      ])
    }))

  it.effect("draws by hand the field of a branch only in the rows that are on it", () =>
    Effect.gen(function*() {
      const calls = new Set<string>()
      const play = yield* HtmlPlay.make(
        pageOf(
          Schema.Struct({ owners: Schema.Array(Schema.Struct({ pet: Pet })) }),
          (h, { AutoGen, Input }) =>
            AutoGen(h, {
              draw: {
                "owners.pet.lives": (path) => {
                  calls.add(path)
                  return h.div.attr("class", "by-hand").children(Input(h, path))
                }
              }
            }),
          { initial: { owners: [{ pet: cat }, { pet: dog }] } }
        ),
        {}
      )
      const byHand = Locator.className("by-hand")
      yield* play.expect(byHand).toHaveCount(1)
      yield* play.expect(Locator.inside(group("Owners 1"), byHand)).toExist()
      yield* play.click(radio("Dog").pipe(Locator.inside(group("Owners 1"))))
      yield* play.expect(byHand).toBeAbsent()
      assert.deepStrictEqual([...calls], ["owners.#0.pet.lives"])
    }))

  const Meta = Schema.Struct({
    people: Schema.Array(Schema.Struct({
      name: Schema.NonEmptyString,
      meta: Schema.Record(Schema.String, Schema.String)
    }))
  })
  const withMeta = { initial: { people: [{ name: "Ada", meta: {} }, { name: "Bob", meta: {} }] } }

  it.effect("warns once about a field it can't draw", () =>
    Effect.gen(function*() {
      const texts = yield* warnings(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf(Meta, (h, { AutoGen }) => [AutoGen(h), AutoGen(h, { pick: ["people.meta"] })], withMeta),
          {}
        )
        assert.deepStrictEqual(names(play), ["people.0.name", "people.1.name"])
      }))
      assert.deepStrictEqual(texts, [
        "OmegaForm TeamForm: AutoGen can't draw \"people.meta\". Give it a function in `draw`"
      ])
    }))

  it.effect("doesn't warn about one drawn by hand or left out", () =>
    Effect.gen(function*() {
      const texts = yield* warnings(Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf(Meta, (h, { AutoGen }) => AutoGen(h, { draw: { "people.meta": () => "By hand" } }), withMeta),
          {}
        )
        yield* play.expect(group("People 2")).toHaveText(/By hand/)
        yield* HtmlPlay.make(pageOf(Meta, (h, { AutoGen }) => AutoGen(h, { omit: ["people.meta"] }), withMeta), {})
      }))
      assert.deepStrictEqual(texts, [])
    }))

  it.effect("splits a form in two", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(Schema.Struct({ a: Schema.String, b: Schema.String, c: Schema.String }), (h, { AutoGen }) => [
          AutoGen(h, { pick: ["b"] }),
          AutoGen(h, { omit: ["b"] })
        ]),
        {}
      )
      assert.deepStrictEqual(names(play), ["b", "a", "c"])
    }))

  it.effect("translates its own texts", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf(People, (h, { AutoGen }) => AutoGen(h), {
          initial: people("Ada"),
          trans: {
            "form.add_row": "Aggiungi",
            "form.remove_part": "Togli",
            "form.row_title": ({ label, row }) => `${label} n. ${row}`
          }
        }),
        {}
      )
      yield* play.expect(button("Aggiungi People")).toExist()
      yield* play.expect(group("Person n. 1")).toExist()
      yield* play.expect(button("Togli Person n. 1")).toExist()
    }))

  it.effect("takes the classes of its marks", () =>
    Effect.gen(function*() {
      const classes = {
        section: "c-section",
        "section-title": "c-section-title",
        "section-add": "c-section-add",
        "section-remove": "c-section-remove",
        "list-title": "c-list-title"
      }
      const Styled = OmegaForm.init({ classes }).make(
        "StyledForm",
        Schema.Struct({
          address: Address,
          billing: Schema.NullOr(Home),
          shipping: Schema.NullOr(Home),
          links: Schema.Array(Schema.String)
        })
      )
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          Styled.Form(h, {
            props: { initial: { billing: home } },
            view: ({ root }) => root(h.form).children(Styled.AutoGen(h, { omit: ["address.geo"] }))
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* play.expect(mark("section")).toHaveCount(2)
      for (const [name, value] of Object.entries(classes)) {
        yield* play.expect(mark(name)).toExist()
        yield* play.expect(mark(name).pipe(Locator.and(Locator.not(Locator.className(value))))).toBeAbsent()
      }
    }))

  it.effect("draws again one of 100 fields on an edit", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageOf(Hundred, (h, { AutoGen }) => AutoGen(h)), {})
      assert.deepStrictEqual(names(play), hundred)
      views.clear()
      yield* play.type(named("f42"), "y")
      yield* play.expect(named("f42")).toHaveValue("y")
      assert.strictEqual(views.get("TeamFormControl"), 1)
    }))
})
