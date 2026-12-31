import { layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const textbox = (name: string) => HtmlLocator.role("textbox", { name })
  const button = (name: string) => HtmlLocator.role("button", { name })
  const [postcode, city, save, reset] = [textbox("Postcode"), textbox("City"), button("Save"), button("Reset")] as const
  const dirty = Locator.testId("dirty")
  const quiet = { model: Schema.Null, message: Schema.Never } as const

  const Address = Schema.Struct({
    postcode: Schema.NonEmptyString,
    city: Schema.NonEmptyString.check(Schema.isMinLength(3))
  })

  let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()

  class SaveAddress extends Command.Service<SaveAddress>()("SaveAddress", { error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.suspend(() => Deferred.await(answer)))
  }

  class FindCity extends Command.Service<FindCity>()("FindCity", {
    args: { postcode: Schema.String },
    success: Schema.String,
    mode: "switch"
  }) {
    static readonly layer = this.toLayer(({ postcode }) =>
      Effect.succeed(postcode === "00184" ? "Roma" : "Milano").pipe(Effect.delay("1 second"))
    )
  }

  const AddressForm = OmegaForm.init().make("AddressForm", Address, { save: () => SaveAddress.make() })

  const Message = UiSchema.TaggedEnum({
    Clicked: { city: Schema.String },
    ChangedPostcode: { postcode: Schema.String },
    WentClean: {},
    FoundCity: { city: Schema.String }
  })

  const CityFill = Html.component({
    name: "CityFill",
    props: Schema.Struct({ postcode: Schema.String, dirty: Schema.Boolean, saving: Schema.Boolean }),
    model: Schema.Null,
    message: Message
  }).make({
    init: () => null,
    onPropsChange: (now, before) => {
      if (before.saving && !now.saving) return undefined
      if (!now.dirty) return before.dirty ? Message.WentClean() : undefined
      return now.postcode === before.postcode ? undefined : Message.ChangedPostcode({ postcode: now.postcode })
    },
    update: {
      Clicked: ($, { city }) => $.send(AddressForm.Form, AddressForm.write("city", city)),
      ChangedPostcode: ($, { postcode }) =>
        $.run(FindCity.make({ postcode }).pipe(Command.map((city) => Message.FoundCity({ city })))),
      WentClean: ($) => $.run(Command.interrupt(FindCity)),
      FoundCity: ($, { city }) => $.send(AddressForm.Form, AddressForm.write("city", city))
    },
    view: (h) =>
      h.div(
        ["Napoli", "x"].map((city) => h.button.key(city).on("click", Message.Clicked({ city })).children(`Use ${city}`))
      )
  })

  const AddressPage = Html.component({
    ...quiet,
    name: "AddressPage",
    props: Schema.Struct({ postcode: Schema.String, city: Schema.String })
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      AddressForm.Form(h, {
        props: { initial: h.props },
        view: ({ isDirty, reset, root, saving, submit, values }) =>
          h.div(
            root(h.form).children(
              AddressForm.Input(h, "postcode"),
              AddressForm.Input(h, "city"),
              reset(h.button).children("Reset"),
              submit(h.button).children("Save")
            ),
            h.span.attr("data-testid", "dirty").children(String(isDirty)),
            CityFill(h, { props: { postcode: values.postcode ?? "", dirty: isDirty, saving } })
          )
      })
  })

  const wait = TestClock.adjust("2 seconds")

  const layers = Layer.mergeAll(TestHost.layer(), SaveAddress.layer, FindCity.layer)

  layer(layers, { buildPerTest: true })("write", (it) => {
    const open = (initial = { postcode: "20121", city: "By hand" }) =>
      Effect.suspend(() => {
        answer = Deferred.makeUnsafe()
        return HtmlPlay.make(AddressPage, initial)
      })

    it.effect("writes from a button outside the form element", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Use Napoli"))
        yield* play.expect(city).toHaveValue("Napoli")
        yield* play.expect(dirty).toHaveText("true")
      }))

    it.effect("corrects the errors on show and shows no new one", () =>
      Effect.gen(function*() {
        const play = yield* open({ postcode: "", city: "" })
        yield* play.click(button("Use x"))
        yield* play.expect(city).toHaveAttribute("aria-invalid", false)
        yield* play.click(save)
        yield* play.expect(city).toHaveAttribute("aria-invalid", "true")
        yield* play.click(button("Use Napoli"))
        yield* play.expect(city).toHaveAttribute("aria-invalid", false)
        yield* play.expect(postcode).toHaveAttribute("aria-invalid", "true")
      }))

    it.effect("hides the server's error on that field", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(save)
        const errors = [{ path: "city", message: "Unknown city" }]
        yield* Deferred.fail(answer, new OmegaForm.Rejected({ errors }))
        yield* play.expect(city).toHaveAttribute("aria-invalid", "true")
        yield* play.click(button("Use Napoli"))
        yield* play.expect(city).toHaveAttribute("aria-invalid", false)
      }))

    it.effect("keeps what is written during a save, and the form dirty", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(save)
        yield* play.click(button("Use Napoli"))
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(save).toHaveAttribute("data-loading", false)
        yield* play.expect(city).toHaveValue("Napoli")
        yield* play.expect(dirty).toHaveText("true")
        yield* play.click(reset)
        yield* play.expect(city).toHaveValue("By hand")
      }))

    it.effect("fills in the city of a postcode, and not on the first render", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* wait
        yield* play.expect(city).toHaveValue("By hand")
        yield* play.type(postcode, "00184")
        yield* wait
        yield* play.expect(city).toHaveValue("Roma")
      }))

    it.effect("a reset keeps the starting city, also with a lookup running", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(postcode, "00184")
        yield* wait
        yield* play.click(reset)
        yield* wait
        yield* play.expect(city).toHaveValue("By hand")

        yield* play.type(postcode, "00184")
        yield* wait
        yield* play.type(postcode, "20121")
        yield* play.click(reset)
        yield* wait
        yield* play.expect(city).toHaveValue("By hand")
      }))

    it.effect("a save faster than the lookup doesn't stop it", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(postcode, "00184")
        yield* play.click(save)
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(dirty).toHaveText("false")
        yield* wait
        yield* play.expect(city).toHaveValue("Roma")
        yield* play.expect(dirty).toHaveText("true")
      }))

    it.effect("a list written whole shows no new error on its rows", () =>
      Effect.gen(function*() {
        const Links = OmegaForm.init().make("LinksForm", Schema.Struct({ links: Schema.Array(Schema.NonEmptyString) }))
        const Empty = Html.component({ ...quiet, name: "Empty", message: UiSchema.TaggedEnum({ Clicked: {} }) }).make({
          init: () => null,
          update: ($) => $.send(Links.Form, Links.write("links", ["", ""])),
          view: (h) => h.button.on("click", { _tag: "Clicked" }).children("Empty all")
        })
        const Page = Html.component({ ...quiet, name: "LinksPage" }).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            Links.Form(h, {
              props: { initial: { links: ["", "ok"] } },
              view: ({ root, submit }) =>
                h.div(root(h.form).children(Links.AutoGen(h), submit(h.button).children("Save")), Empty(h, {}))
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.click(save)
        yield* play.expect(Locator.attr("aria-invalid", "true")).toHaveCount(1)
        yield* play.click(button("Empty all"))
        yield* play.expect(Locator.attr("aria-invalid", "true")).toHaveCount(1)
      }))

    it.effect("follows a row by its path, and does nothing once it is gone", () =>
      Effect.gen(function*() {
        const People = OmegaForm.init().make(
          "PeopleForm",
          Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.String })) })
        )
        const Rename = Html.component({
          name: "Rename",
          props: Schema.Struct({ path: Schema.TemplateLiteral(["people.", Schema.Number]) }),
          model: Schema.Struct({ path: Schema.TemplateLiteral(["people.", Schema.Number]) }),
          message: UiSchema.TaggedEnum({ Clicked: {} })
        }).make({
          init: ($) => ({ path: $.props.path }),
          update: ($) => $.send(People.Form, People.write(`${$.model.path}.name`, "Grace")),
          view: (h) => h.button.on("click", { _tag: "Clicked" }).children("Rename")
        })
        const Page = Html.component({ ...quiet, name: "PeoplePage" }).make({
          init: () => null,
          update: ($) => $.model,
          view: (h) =>
            People.Form(h, {
              props: { initial: { people: [{ name: "Zoe" }, { name: "Ada" }, { name: "Eva" }] } },
              view: ({ array, root, values }) => {
                const { rows } = array("people")
                const last = rows.at(-1)
                return h.div(
                  root(h.form).children(rows.map((row) => row.remove(h.button).children(`Remove ${row.index}`))),
                  h.output(JSON.stringify(values.people)),
                  last === undefined ? null : Rename(h, { props: { path: last.path } })
                )
              }
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        const output = HtmlLocator.role("status")
        yield* play.click(button("Remove 0"))
        yield* play.click(button("Rename"))
        yield* play.expect(output).toHaveText("[{\"name\":\"Ada\"},{\"name\":\"Grace\"}]")
        yield* play.click(button("Remove 1"))
        yield* play.click(button("Rename"))
        yield* play.expect(output).toHaveText("[{\"name\":\"Ada\"}]")
      }))
  })
}
