import { assert, layer, vi } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { TestConsole } from "effect/testing"
import { Command, type Component, Renderer, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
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
          view: ({ clear, isValid, reset, root, submit }) =>
            root(h.form).children(
              h.div.attr("id", "drawn").children(draw(h, made)),
              Errors(h),
              Status(h),
              h.span.attr("data-testid", "valid").children(String(isValid)),
              reset(h.button).children("Reset"),
              clear(h.button).children("Clear"),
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
  const valid = Locator.attr("data-testid", "valid")
  const mark = (value: string) => Locator.attr("data-omega-form", value)
  const [save, summary, status] = [button("Save"), HtmlLocator.role("alert"), HtmlLocator.role("status")] as const

  interface Playing {
    readonly root: { readonly query: (locator: Locator.Locator) => Locator.Node | undefined }
  }
  const names = ({ root }: Playing) => {
    const drawn = root.query(Locator.attr("id", "drawn"))
    const controls = drawn === undefined
      ? []
      : Locator.elements(drawn).filter(({ attrs }) => attrs?.["type"] !== "hidden")
    const found = controls.flatMap(({ attrs }) => attrs?.["name"] ?? [])
    return [...new Set(found)]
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

    it.effect("never lets people remove a struct that a default would bring back", () =>
      Effect.gen(function*() {
        const other = { street: "Via Po", city: "Rome" }
        const given = Effect.succeed(home)
        const always = [Home.pipe(Schema.withDecodingDefaultKey(given)), Home.pipe(Schema.withDecodingDefault(given))]
        for (const address of always) {
          const play = yield* drawAll(Schema.Struct({ address }), { address: other })
          yield* play.expect(group("Address")).toExist()
          yield* play.expect(button("Remove Address")).toBeAbsent()
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: other } })])
        }
        const maybe = Schema.NullOr(Home)
        const nullable = [
          maybe.pipe(Schema.withDecodingDefaultKey(given)),
          maybe.pipe(Schema.withDecodingDefault(given))
        ]
        for (const address of nullable) {
          const play = yield* drawAll(Schema.Struct({ address }))
          yield* play.click(button("Remove Address"))
          yield* play.expect(button("Add Address")).toExist()
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: null } })])
        }
      }))

    it.effect("saves null for a struct that went, when its default is only for decoding", () =>
      Effect.gen(function*() {
        const address = Schema.NullOr(Home).pipe(
          Schema.withDecodingDefault(Effect.succeed(home), { encodingStrategy: "omit" })
        )
        const play = yield* drawAll(Schema.Struct({ address }), { address: { street: "Via Po", city: "Rome" } })
        yield* play.click(button("Remove Address"))
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: null } })])
      }))

    it.effect("shows from the start a struct whose default is only for decoding", () =>
      Effect.gen(function*() {
        const omit = { encodingStrategy: "omit" } as const
        const given = Effect.succeed(home)
        const nullable = Schema.NullOr(Home)
        const all = [
          Home.pipe(Schema.withDecodingDefault(given, omit)),
          Home.pipe(Schema.withDecodingDefaultKey(given, omit)),
          Home.pipe(Schema.withDecodingDefaultType(given, omit)),
          Home.pipe(Schema.withDecodingDefaultTypeKey(given, omit)),
          nullable.pipe(Schema.withDecodingDefault(given, omit)),
          nullable.pipe(Schema.withDecodingDefaultKey(given, omit)),
          nullable.pipe(Schema.withDecodingDefaultType(given, omit)),
          nullable.pipe(Schema.withDecodingDefaultTypeKey(given, omit))
        ]
        for (const address of all) {
          const play = yield* drawAll(Schema.Struct({ address }))
          yield* play.expect(button("Add Address")).toBeAbsent()
          yield* play.expect(textbox("Street")).toHaveValue(home.street)
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { address: home } })])
        }
      }))

    it.effect("asks for the fields of an optional struct once it is added", () =>
      Effect.gen(function*() {
        const play = yield* drawAll(Addressed)
        yield* play.click(button("Add Address"))
        yield* play.expect(button("Add Address")).toBeAbsent()
        yield* play.expect(group("Address")).toExist()
        yield* play.expect(mark("error").pipe(Locator.and(Locator.not(Locator.text("", { exact: true }))))).toBeAbsent()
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

    it.effect("shows no error on the fields of a struct added after an error on the struct itself", () =>
      Effect.gen(function*() {
        const Needed = Addressed.check(
          Schema.makeFilter(({ address }) => address !== null || { path: ["address"], issue: "Give an address" })
        )
        const play = yield* drawAll(Needed)
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Address Give an address/)
        yield* play.click(button("Add Address"))
        yield* play.expect(group("Address")).toExist()
        yield* play.expect(summary).toHaveText("")
        yield* play.expect(valid).toHaveText("false")
        yield* play.click(save)
        yield* play.expect(link("Street")).toExist()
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
        yield* play.expect(mark("error").pipe(Locator.and(Locator.not(Locator.text("", { exact: true }))))).toBeAbsent()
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

    it.effect("draws by itself a field whose function in draw is undefined", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          // SAFETY: it compiles in a project without `exactOptionalPropertyTypes`.
          pageOf(Flat, (h, { AutoGen }) => AutoGen(h, { draw: { string: undefined } as {} })),
          {}
        )
        assert.deepStrictEqual(names(play), ["string", "number"])
      }))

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

    const isMissing = (name: string) =>
      `OmegaForm TeamForm: "${name}" isn't on the page and nobody gave it a value. `
      + "Put it in `initial`, or give it a default in the schema"
    const Named = Schema.Struct({ id: Schema.String, name: Schema.NonEmptyString })
    const withoutId = <E extends { readonly id: string }>(schema: Schema.Codec<E, E>, initial: unknown) =>
      HtmlPlay.make(
        // SAFETY: `E` has an `id`, but the paths of a generic type stay unresolved.
        pageOf(schema, (h, { AutoGen }) => AutoGen(h, { omit: ["id" as never] }), { initial }),
        {}
      )

    it.effect("stops the submit when a field left out has no value", () =>
      Effect.gen(function*() {
        for (const options of [{ omit: ["id"] }, { pick: ["name"] }] as const) {
          const play = yield* HtmlPlay.make(
            pageOf(Named, (h, { AutoGen }) => AutoGen(h, options), { initial: {} }),
            {}
          )
          yield* play.type(textbox("Name"), "Ada")
          yield* play.expect(summary).toHaveText("")
          yield* play.click(save)
          yield* play.expect(summary).toHaveText("The form includes errorsId Enter a value")
          yield* play.expect(HtmlLocator.role("link")).toBeAbsent()
          yield* play.expect(valid).toHaveText("false")
          assert.deepStrictEqual(play.root.emitted, [])
        }
        assert.deepStrictEqual(yield* TestConsole.errorLines, [isMissing("id"), isMissing("id")])
      }))

    it.effect("stops the submit on a branch where a field around a picked one is a value of its own", () =>
      Effect.gen(function*() {
        const Reached = Schema.Struct({
          pet: Schema.Union([
            Schema.TaggedStruct("Cat", { contact: Schema.Struct({ city: Schema.String }) }),
            Schema.TaggedStruct("Dog", { contact: Schema.String })
          ])
        })
        const play = yield* HtmlPlay.make(
          pageOf(Reached, (h, { AutoGen }) => AutoGen(h, { pick: ["pet._tag", "pet.contact.city"] }), {
            initial: { pet: { _tag: "Cat" } }
          }),
          {}
        )
        yield* play.expect(textbox("City (optional)")).toExist()
        yield* play.click(radio("Dog"))
        yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()
        yield* play.click(save)
        yield* play.expect(summary).toHaveText("The form includes errorsContact Enter a value")
        assert.deepStrictEqual(play.root.emitted, [])
        assert.deepStrictEqual(yield* TestConsole.errorLines, [isMissing("pet.contact")])
      }))

    it.effect("isn't valid while a field left out would stop the submit, before one too", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf(
            Named,
            (h, { AutoGen, Input }) =>
              AutoGen(h, { omit: ["id"], draw: { name: (path) => Input(h, path, { validateOnBlur: true }) } }),
            { initial: {} }
          ),
          {}
        )
        yield* play.expect(valid).toHaveText("undefined")
        yield* play.type(textbox("Name"), "Ada")
        yield* play.focus(textbox("Name"))
        yield* play.blur(textbox("Name"))
        yield* play.expect(valid).toHaveText("false")
        yield* play.expect(summary).toHaveText("")
      }))

    it.effect("isn't valid once a new row lacks a field left out, and says so only on submit", () =>
      Effect.gen(function*() {
        const Rows = Schema.Struct({
          title: Schema.NonEmptyString,
          people: Schema.Array(Schema.Struct({ id: Schema.String, note: Schema.String }))
        })
        const play = yield* HtmlPlay.make(
          pageOf(Rows, (h, { AutoGen }) => AutoGen(h, { omit: ["people.id"] }), { initial: {} }),
          {}
        )
        yield* play.click(save)
        yield* play.click(button("Add another People"))
        yield* play.type(textbox("Title"), "Team")
        yield* play.expect(valid).toHaveText("false")
        yield* play.expect(summary).toHaveText("")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText("The form includes errorsId (row 1) Enter a value")
      }))

    it.effect("forgets the error on a field left out when its struct or its branch goes", () =>
      Effect.gen(function*() {
        const Place = Schema.Struct({
          address: Schema.NullOr(Schema.Struct({ id: Schema.String, zip: Schema.String }))
        })
        const play = yield* HtmlPlay.make(
          pageOf(Place, (h, { AutoGen }) => AutoGen(h, { omit: ["address.id"] })),
          {}
        )
        yield* play.click(button("Add Address"))
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Id Enter a value/)
        yield* play.click(button("Remove Address"))
        yield* play.click(button("Add Address"))
        yield* play.expect(summary).toHaveText("")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Id Enter a value/)

        const Tagged = Schema.Union([
          Schema.TaggedStruct("Cat", { id: Schema.String }),
          Schema.TaggedStruct("Dog", { breed: Schema.String })
        ])
        const pets = yield* HtmlPlay.make(
          pageOf(Schema.Struct({ pet: Tagged }), (h, { AutoGen }) => AutoGen(h, { omit: ["pet.id"] }), {
            initial: { pet: { _tag: "Cat" } }
          }),
          {}
        )
        yield* pets.click(save)
        yield* pets.expect(summary).toHaveText(/Id Enter a value/)
        yield* pets.click(radio("Dog"))
        yield* pets.click(radio("Cat"))
        yield* pets.expect(summary).toHaveText("")
      }))

    it.effect("keeps the error on a field left out while the others are filled in", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf(
            Named,
            (h, { AutoGen, Input }) =>
              AutoGen(h, { omit: ["id"], draw: { name: (path) => Input(h, path, { validateOnBlur: true }) } }),
            { initial: {} }
          ),
          {}
        )
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Name Enter a value/)
        yield* play.expect(summary).toHaveText(/Id Enter a value/)
        yield* play.type(textbox("Name"), "Ada")
        yield* play.expect(summary).toHaveText("The form includes errorsId Enter a value")
        yield* play.expect(valid).toHaveText("false")
        yield* play.click(save)
        yield* play.type(textbox("Name"), "Bob")
        yield* play.focus(textbox("Name"))
        yield* play.blur(textbox("Name"))
        yield* play.expect(summary).toHaveText("The form includes errorsId Enter a value")
        yield* play.expect(valid).toHaveText("false")
      }))

    it.effect("saves a field left out with the value of initial or of the schema", () =>
      Effect.gen(function*() {
        const WithDefault = Schema.Struct({
          id: Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed("7"))),
          name: Schema.NonEmptyString
        })
        const given = [
          [yield* withoutId(Named, { id: "42" }), "42"],
          [yield* withoutId(Named, { id: "" }), ""],
          [yield* withoutId(WithDefault, {}), "7"]
        ] as const
        for (const [play, id] of given) {
          yield* play.type(textbox("Name"), "Ada")
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { id, name: "Ada" } })])
          yield* play.expect(valid).toHaveText("true")
        }
      }))

    it.effect("shows one error on a field left out that the schema refuses too", () =>
      Effect.gen(function*() {
        const { AutoGen, Errors, Form } = formOf(Schema.Struct({ id: Schema.NonEmptyString }))
        const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Form(h, {
              props: { initial: {} },
              view: ({ field, root, submit }) =>
                root(h.form).children(
                  AutoGen(h, { omit: ["id"] }),
                  Errors(h),
                  h.span.attr("data-testid", "errors").children(field("id").errors.join(", ")),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(summary).toHaveText("The form includes errorsId Enter a value")
        yield* play.expect(Locator.attr("data-testid", "errors")).toHaveText("Enter a value")
      }))

    it.effect("saves a field left out that is drawn elsewhere", () =>
      Effect.gen(function*() {
        const byInput = yield* HtmlPlay.make(
          pageOf(Named, (h, { AutoGen, Input }) => [AutoGen(h, { omit: ["id"] }), Input(h, "id")], { initial: {} }),
          {}
        )
        const byAutoGen = yield* HtmlPlay.make(
          pageOf(Named, (h, { AutoGen }) => [AutoGen(h, { omit: ["id"] }), AutoGen(h, { pick: ["id"] })], {
            initial: {}
          }),
          {}
        )
        const byNobody = yield* HtmlPlay.make(pageOf(Named, (h, { Input }) => Input(h, "name"), { initial: {} }), {})
        for (const play of [byInput, byAutoGen, byNobody]) {
          yield* play.type(textbox("Name"), "Ada")
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { id: "", name: "Ada" } })])
        }
      }))

    it.effect("misses after a clear what only initial gave, and forgets the error on a reset or a clear", () =>
      Effect.gen(function*() {
        const play = yield* withoutId(Named, { id: "42" })
        for (const start of ["Reset", "Clear"]) {
          yield* play.click(button("Clear"))
          yield* play.type(textbox("Name"), "Ada")
          yield* play.click(save)
          yield* play.expect(summary).toHaveText(/Id Enter a value/)
          yield* play.click(button(start))
          yield* play.expect(summary).toHaveText("")
          yield* play.expect(valid).toHaveText("undefined")
        }
        assert.deepStrictEqual(play.root.emitted, [])
      }))

    it.effect("misses a field left out in a new row, not in the ones of initial", () =>
      Effect.gen(function*() {
        const Rows = Schema.Struct({ people: Schema.Array(Named) })
        const play = yield* HtmlPlay.make(
          pageOf(Rows, (h, { AutoGen }) => AutoGen(h, { omit: ["people.id"] }), {
            initial: { people: [{ id: "1", name: "Ada" }, { id: "", name: "Bob" }] }
          }),
          {}
        )
        yield* play.click(button("Remove People 1"))
        yield* play.click(save)
        const bob = { id: "", name: "Bob" }
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { people: [bob] } })])
        yield* play.click(button("Add another People"))
        yield* play.type(named("people.1.name"), "Cy")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText("The form includes errorsId (row 2) Enter a value")
        yield* play.click(button("Remove People 1"))
        yield* play.expect(summary).toHaveText("The form includes errorsId (row 1) Enter a value")
        yield* play.click(button("Add another People"))
        yield* play.type(named("people.1.name"), "Di")
        yield* play.expect(summary).toHaveText("The form includes errorsId (row 1) Enter a value")
        yield* play.click(save)
        yield* play.expect(summary).toHaveText(/Id \(row 1\) Enter a value.*Id \(row 2\) Enter a value/)
        assert.lengthOf(play.root.emitted, 1)
        assert.deepStrictEqual(yield* TestConsole.errorLines, [isMissing("people.id"), isMissing("people.id")])
      }))

    it.effect("saves a recursive list that AutoGen doesn't draw", () =>
      Effect.gen(function*() {
        interface Comment {
          readonly text: string
          readonly replies: ReadonlyArray<Comment>
        }
        const Comment = Schema.Struct({
          text: Schema.String,
          replies: Schema.Array(Schema.suspend((): Schema.Codec<Comment> => Comment))
        })
        const play = yield* drawAll(Comment)
        yield* play.type(textbox("Text (optional)"), "Hi")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { text: "Hi", replies: [] } })])
      }).pipe(warnings))

    it.effect("doesn't save when a field left out has no value", () =>
      Effect.gen(function*() {
        const saved = vi.fn(() => Wait.make())
        const Saving = OmegaForm.init().make("SavingForm", Named, { save: saved })
        const pageWith = (initial: { readonly id?: string; readonly name: string }) =>
          Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
            init: () => null,
            update: ($) => $.model,
            view: (h) =>
              Saving.Form(h, {
                props: { initial },
                view: ({ root, submit }) =>
                  root(h.form).children(Saving.AutoGen(h, { omit: ["id"] }), submit(h.button).children("Save"))
              })
          })
        const stopped = yield* HtmlPlay.make(pageWith({ name: "Ada" }), {})
        yield* stopped.click(save)
        yield* stopped.expect(save).toHaveAttribute("aria-disabled", false)
        assert.strictEqual(saved.mock.calls.length, 0)
        const given = yield* HtmlPlay.make(pageWith({ id: "42", name: "Ada" }), {})
        yield* given.click(save)
        yield* given.expect(save).toHaveAttribute("aria-disabled", "true")
        assert.strictEqual(saved.mock.calls.length, 1)
      }))

    it.effect("names a field left out as labelMap does", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf(Named, (h, { AutoGen }) => AutoGen(h, { omit: ["id"], labelMap: { id: "Code" } }), {
            initial: { name: "Ada" }
          }),
          {}
        )
        yield* play.click(save)
        yield* play.expect(summary).toHaveText("The form includes errorsCode Enter a value")
      }))

    it.effect("stops on a list left out, and lets the schema speak first", () =>
      Effect.gen(function*() {
        const lists = [
          [Schema.Array(Schema.String), "Enter a value"],
          [Schema.Array(Schema.String).check(Schema.isMinLength(2)), "Add at least 2"]
        ] as const
        for (const [tags, message] of lists) {
          const play = yield* HtmlPlay.make(
            pageOf(Schema.Struct({ tags }), (h, { AutoGen }) => AutoGen(h, { omit: ["tags"] }), { initial: {} }),
            {}
          )
          yield* play.click(save)
          yield* play.expect(summary).toHaveText(`The form includes errorsTags ${message}`)
          yield* play.expect(HtmlLocator.role("link")).toBeAbsent()
          assert.deepStrictEqual(play.root.emitted, [])
        }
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
        assert.strictEqual(views.get("OmegaFormControl"), 1)
      }))
  })
}
