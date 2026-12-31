import { expect, layer } from "@effect/vitest"
import { Deferred, Effect, Layer, Schema } from "effect"
import { Command, Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

/** What a `Leaving` does around the forms of `OmegaForm`. */
export const tests = ({ OmegaForm }: Subject) => {
  const textbox = (name: string) => HtmlLocator.role("textbox", { name })
  const button = (name: string) => HtmlLocator.role("button", { name })
  const [name, city] = [textbox("Name"), textbox("City")] as const
  const [stay, discard, close] = [button("Stay"), button("Discard"), button("Close")] as const
  const question = Locator.testId("question")
  const dialog = Locator.testId("dialog")

  const AppRoute = Route.union({
    Edit: Route.make("/edit"),
    Home: Route.make("/"),
    List: Route.make("/list")
  })

  let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()
  let history = Router.memoryHistory("/edit")

  class SaveProfile extends Command.Service<SaveProfile>()("SaveProfile", { error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.suspend(() => Deferred.await(answer)))
  }

  const form = OmegaForm.init()
  const Profile = Schema.Struct({ name: Schema.NonEmptyString, nick: Schema.NullOr(Schema.String) })
  const ProfileForm = form.make("ProfileForm", Profile, {
    save: () => SaveProfile.make()
  })
  const AddressForm = form.make("AddressForm", Schema.Struct({ city: Schema.NonEmptyString }))

  const Rename = Html.component({
    name: "Rename",
    model: Schema.Null,
    message: UiSchema.TaggedEnum({ Clicked: {} })
  }).make({
    init: () => null,
    update: ($) => $.send(ProfileForm.Form, ProfileForm.write("name", "Linus")),
    view: (h) => h.button.on("click", { _tag: "Clicked" }).children("Rename")
  })

  const Message = UiSchema.TaggedEnum({
    FollowedLink: {},
    Saved: {},
    ToggledAddress: {},
    AskedToClose: {},
    Closed: {},
    Stayed: {}
  })

  const EditPage = Html.component({
    name: "EditPage",
    props: Schema.Struct({ goesOnSave: Schema.Boolean, closesOnSave: Schema.Boolean }),
    model: Schema.Struct({ address: Schema.Boolean, dialog: Schema.Literals(["open", "closing", "closed"]) }),
    message: Message
  }).make({
    init: () => ({ address: true, dialog: "open" }),
    update: {
      FollowedLink: ($) => $.run(Router.push(AppRoute, AppRoute.List()).pipe(Command.asNoop)),
      Saved: ($) => {
        if ($.props.closesOnSave) return $.evolve({ dialog: "closing" })
        return $.props.goesOnSave ? $.run(Router.push(AppRoute, AppRoute.List()).pipe(Command.asNoop)) : $.model
      },
      ToggledAddress: ($) => $.evolve({ address: !$.model.address }),
      AskedToClose: ($) => $.evolve({ dialog: "closing" }),
      Closed: ($) => $.evolve({ dialog: "closed" }),
      Stayed: ($) => $.evolve({ dialog: "open" })
    },
    view: (h, { address, dialog }) =>
      h.div(
        h.button.on("click", Message.FollowedLink()).children("List"),
        h.button.on("click", Message.ToggledAddress()).children("Toggle address"),
        h.button.on("click", Message.AskedToClose()).children("Close"),
        dialog === "closed"
          ? null
          : OmegaForm.Leaving(h, {
              props: { closing: dialog === "closing" },
              onEmit: { Closed: () => Message.Closed(), Stayed: () => Message.Stayed() },
              view: ({ asking, discard, question, stay }) =>
                h.div.attr("data-testid", "dialog").children(
                  ProfileForm.Form(h, {
                    props: { initial: { name: "Ada" } },
                    onEmit: { Submitted: () => Message.Saved() },
                    view: ({ clear, reset, root, submit }) =>
                      root(h.form).children(
                        ProfileForm.Input(h, "name"),
                        submit(h.button).children("Save"),
                        reset(h.button).children("Reset"),
                        clear(h.button).children("Clear"),
                        Rename(h, {})
                      )
                  }),
                  address
                    ? AddressForm.Form(h, {
                        props: { initial: { city: "London" } },
                        view: ({ root }) => root(h.form).children(AddressForm.Input(h, "city"))
                      })
                    : null,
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

  const PageForm = form.make("PageForm", Profile, { save: () => SaveProfile.make() })
  const NickForm = form.make("NickForm", Schema.Struct({ nick: Schema.NullOr(Schema.String) }), {
    save: () => SaveProfile.make()
  })

  const NestedPage = Html.component({
    name: "NestedPage",
    model: Schema.Literals(["open", "closing", "closed"]),
    message: Message
  }).make({
    init: () => "open",
    update: {
      FollowedLink: ($) => $.run(Router.push(AppRoute, AppRoute.List()).pipe(Command.asNoop)),
      Saved: ($) => $.model,
      ToggledAddress: ($) => $.model,
      AskedToClose: () => "closing",
      Closed: () => "closed",
      Stayed: () => "open"
    },
    view: (h, dialog) =>
      h.div(
        h.button.on("click", Message.FollowedLink()).children("List"),
        h.button.on("click", Message.AskedToClose()).children("Close"),
        OmegaForm.Leaving(h, {
          view: ({ asking, discard }) =>
            h.div(
              PageForm.Form(h, {
                props: { initial: { name: "Ada" } },
                view: ({ root, submit }) =>
                  root(h.form).children(PageForm.Input(h, "name"), submit(h.button).children("Save"))
              }),
              NickForm.Form(h, {
                view: ({ root, submit }) =>
                  root(h.form).children(NickForm.Input(h, "nick"), submit(h.button).children("Save second"))
              }),
              asking
                ? h.div.attr("data-testid", "page question").children(discard(h.button).children("Discard"))
                : null,
              dialog === "closed"
                ? null
                : OmegaForm.Leaving(h, {
                    props: { closing: dialog === "closing" },
                    onEmit: { Closed: () => Message.Closed(), Stayed: () => Message.Stayed() },
                    view: ({ asking, discard }) =>
                      h.div(
                        AddressForm.Form(h, {
                          props: { initial: { city: "London" } },
                          view: ({ root }) => root(h.form).children(AddressForm.Input(h, "city"))
                        }),
                        asking
                          ? h.div.attr("data-testid", "question").children(discard(h.button).children("Discard"))
                          : null
                      )
                  })
            )
        })
      )
  })

  /** Two panels side by side, under the `Leaving` of the layout. */
  const SiblingsPage = Html.component({
    name: "SiblingsPage",
    model: Schema.Null,
    message: UiSchema.TaggedEnum({ FollowedLink: {} })
  }).make({
    init: () => null,
    update: ($) => $.run(Router.push(AppRoute, AppRoute.List()).pipe(Command.asNoop)),
    view: (h) =>
      OmegaForm.Leaving(h, {
        view: () =>
          h.div(
            h.button.on("click", { _tag: "FollowedLink" }).children("List"),
            OmegaForm.Leaving(h, {
              key: "profile",
              view: ({ asking, discard }) =>
                h.div(
                  PageForm.Form(h, {
                    props: { initial: { name: "Ada" } },
                    view: ({ root, submit }) =>
                      root(h.form).children(PageForm.Input(h, "name"), submit(h.button).children("Save"))
                  }),
                  asking
                    ? h.div.attr("data-testid", "page question").children(discard(h.button).children("Discard"))
                    : null
                )
            }),
            OmegaForm.Leaving(h, {
              key: "address",
              view: ({ asking, discard, stay }) =>
                h.div(
                  AddressForm.Form(h, {
                    props: { initial: { city: "London" } },
                    view: ({ root }) => root(h.form).children(AddressForm.Input(h, "city"))
                  }),
                  asking
                    ? h.div.attr("data-testid", "question").children(
                        stay(h.button).children("Stay"),
                        discard(h.button).children("Discard")
                      )
                    : null
                )
            })
          )
      })
  })

  const layers = Layer.mergeAll(
    TestHost.layer(),
    SaveProfile.layer,
    Layer.unwrap(Effect.sync(() => {
      history = Router.memoryHistory("/")
      return Router.memory({ routes: AppRoute, history })
    }))
  )

  layer(layers, { buildPerTest: true })("Leaving", (it) => {
    const open = (props = { goesOnSave: false, closesOnSave: false }) =>
      Effect.suspend(() => {
        answer = Deferred.makeUnsafe()
        return Effect.andThen(
          Router.Router.use((router) => router.push(AppRoute.Edit())),
          HtmlPlay.make(EditPage, props)
        )
      })
    const at = () => history.entries()[history.index()]
    const held = Router.Router.use((router) => Effect.sync(() => router.blocked()))
    const refusal = new OmegaForm.Rejected({ errors: [{ path: "name", message: "taken" }] })

    it.effect("lets people go from a clean form, also after they undo a change", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        expect(yield* held).toBe(true)
        yield* play.type(name, "Ada")
        expect(yield* held).toBe(false)
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(0)
        expect(at()).toBe("/list")
      }))

    it.effect("asks before a link, and stays with the values", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(1)
        expect(at()).toBe("/edit")
        yield* play.click(stay)
        yield* play.expect(question).toHaveCount(0)
        yield* play.expect(name).toHaveValue("Grace")
        expect(at()).toBe("/edit")
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(1)
      }))

    it.effect("discards and goes where people wanted", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("List"))
        yield* play.click(discard)
        expect(history.entries()).toEqual(["/", "/edit", "/list"])
        expect(at()).toBe("/list")
        // The page is still there: what is written from now on is held again.
        yield* play.expect(name).toHaveValue("Ada")
        yield* play.type(name, "Grace")
        expect(yield* held).toBe(true)
      }))

    it.effect("discards and goes back", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        history.go(-1)
        yield* play.expect(question).toHaveCount(1)
        expect(at()).toBe("/edit")
        yield* play.click(discard)
        expect(at()).toBe("/")
      }))

    it.effect("asks nothing when a save succeeds and then navigates", () =>
      Effect.gen(function*() {
        const play = yield* open({ goesOnSave: true, closesOnSave: false })
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(button("Save")).toHaveAttribute("data-loading", false)
        yield* play.expect(question).toHaveCount(0)
        expect(history.entries()).toEqual(["/", "/edit", "/list"])
      }))

    it.effect("asks nothing when a save succeeds and then closes the dialog", () =>
      Effect.gen(function*() {
        const play = yield* open({ goesOnSave: false, closesOnSave: true })
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(dialog).toHaveCount(0)
      }))

    it.effect("still asks after a refused save", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* Deferred.fail(answer, refusal)
        yield* play.expect(button("Save")).toHaveAttribute("data-loading", false)
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(1)
      }))

    it.effect("waits for the save, then goes", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(0)
        expect(at()).toBe("/edit")
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(button("Save")).toHaveAttribute("data-loading", false)
        yield* play.expect(question).toHaveCount(0)
        expect(at()).toBe("/list")
      }))

    it.effect("waits for the save, then asks when it is refused, even in a clean form", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Save"))
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(0)
        yield* Deferred.fail(answer, refusal)
        yield* play.expect(question).toHaveCount(1)
        expect(at()).toBe("/edit")
        yield* play.click(discard)
        expect(at()).toBe("/list")
      }))

    it.effect("asks also when the refusal has no errors", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(button("Save"))
        yield* play.click(button("List"))
        yield* Deferred.fail(answer, new OmegaForm.Rejected({ errors: [] }))
        yield* play.expect(question).toHaveCount(1)
        expect(at()).toBe("/edit")
      }))

    it.effect("goes after a save, also when another form was refused before", () =>
      Effect.gen(function*() {
        const play = yield* openNested
        yield* play.click(button("Save"))
        yield* Deferred.fail(answer, refusal)
        yield* play.expect(button("Save")).toHaveAttribute("data-loading", false)
        answer = Deferred.makeUnsafe()
        yield* play.type(textbox("Nick (optional)"), "Gracie")
        yield* play.click(button("Save second"))
        yield* play.click(button("List"))
        expect(at()).toBe("/edit")
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(button("Save second")).toHaveAttribute("data-loading", false)
        yield* play.expect(pageQuestion).toHaveCount(0)
        expect(at()).toBe("/list")
      }))

    it.effect("keeps a link followed during a save that then closes the dialog", () =>
      Effect.gen(function*() {
        const play = yield* open({ goesOnSave: false, closesOnSave: true })
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.click(button("List"))
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(dialog).toHaveCount(0)
        expect(at()).toBe("/list")
      }))

    it.effect("waits for the save, then asks when something else isn't saved", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.type(city, "Rome")
        yield* play.click(button("List"))
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(question).toHaveCount(1)
        expect(at()).toBe("/edit")
      }))

    it.effect("waits for the save, then asks when the form was written meanwhile", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.click(button("Rename"))
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(0)
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(question).toHaveCount(1)
        yield* play.expect(name).toHaveValue("Linus")
        expect(at()).toBe("/edit")
      }))

    it.effect("doesn't discard while a form saves", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.type(city, "Rome")
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(1)
        yield* play.click(button("Save"))
        yield* play.expect(question).toHaveCount(0)
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(question).toHaveCount(1)
        yield* play.expect(name).toHaveValue("Grace")
        expect(at()).toBe("/edit")
      }))

    it.effect("asks one question for two forms", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.type(city, "Rome")
        yield* play.click(button("List"))
        yield* play.expect(question).toHaveCount(1)
        yield* play.click(discard)
        yield* play.expect(question).toHaveCount(0)
        expect(at()).toBe("/list")
        yield* play.expect(name).toHaveValue("Ada")
        yield* play.expect(city).toHaveValue("London")
      }))

    it.effect("forgets a form that disappears", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(city, "Rome")
        expect(yield* held).toBe(true)
        yield* play.click(button("Toggle address"))
        expect(yield* held).toBe(false)
        yield* play.click(button("List"))
        expect(at()).toBe("/list")
      }))

    it.effect("holds nobody after a reset, and after a clear", () =>
      Effect.gen(function*() {
        const play = yield* open()
        for (const press of ["Reset", "Clear"]) {
          yield* play.type(name, "Grace")
          expect(yield* held).toBe(true)
          yield* play.click(button(press))
          expect(yield* held).toBe(false)
        }
      }))

    it.effect("closes a clean dialog at once", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.click(close)
        yield* play.expect(dialog).toHaveCount(0)
      }))

    it.effect("asks before closing a dialog, each time", () =>
      Effect.gen(function*() {
        const play = yield* open()
        yield* play.type(name, "Grace")
        yield* play.click(close)
        yield* play.expect(question).toHaveCount(1)
        yield* play.click(stay)
        yield* play.expect(question).toHaveCount(0)
        yield* play.expect(name).toHaveValue("Grace")
        yield* play.click(close)
        yield* play.click(discard)
        yield* play.expect(dialog).toHaveCount(0)
        expect(yield* held).toBe(false)
      }))

    const openNested = Effect.suspend(() => {
      answer = Deferred.makeUnsafe()
      return Effect.andThen(
        Router.Router.use((router) => router.push(AppRoute.Edit())),
        HtmlPlay.make(NestedPage, {})
      )
    })
    const pageQuestion = Locator.testId("page question")

    for (const first of ["page", "dialog"]) {
      it.effect(`asks once for a dialog over a page, both changed, the ${first} first`, () =>
        Effect.gen(function*() {
          const play = yield* openNested
          if (first === "page") yield* play.type(name, "Grace")
          yield* play.type(city, "Rome")
          if (first === "dialog") yield* play.type(name, "Grace")
          yield* play.click(button("List"))
          // The one that changed last asks.
          yield* play.expect(first === "page" ? question : pageQuestion).toHaveCount(1)
          yield* play.expect(first === "page" ? pageQuestion : question).toHaveCount(0)
          yield* play.click(discard)
          yield* play.expect(question).toHaveCount(0)
          yield* play.expect(pageQuestion).toHaveCount(0)
          yield* play.expect(name).toHaveValue("Ada")
          yield* play.expect(city).toHaveValue("London")
          expect(history.entries()).toEqual(["/", "/edit", "/list"])
          yield* play.type(name, "Grace")
          expect(yield* held).toBe(true)
        }))
    }

    for (const [first, second] of [["page", "dialog"], ["dialog", "page"]] as const) {
      it.effect(`forgets the link the ${first} asked about when the ${second} asks about another`, () =>
        Effect.gen(function*() {
          const play = yield* openNested
          const [mine, other] = first === "page" ? [pageQuestion, question] : [question, pageQuestion]
          yield* first === "page" ? play.type(name, "Grace") : play.type(city, "Rome")
          yield* play.click(button("List"))
          yield* play.expect(mine).toHaveCount(1)
          yield* first === "page" ? play.type(city, "Rome") : play.type(name, "Grace")
          history.go(-1)
          yield* play.expect(other).toHaveCount(1)
          yield* play.expect(mine).toHaveCount(0)
          yield* play.click(discard)
          yield* play.expect(name).toHaveValue("Ada")
          yield* play.expect(city).toHaveValue("London")
          expect(at()).toBe("/")
        }))
    }

    it.effect("forgets the link one panel waits for when the one beside it asks about another", () =>
      Effect.gen(function*() {
        answer = Deferred.makeUnsafe()
        yield* Router.Router.use((router) => router.push(AppRoute.Edit()))
        const play = yield* HtmlPlay.make(SiblingsPage, {})
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.click(button("List"))
        yield* play.type(city, "Rome")
        history.go(-1)
        yield* play.expect(question).toHaveCount(1)
        yield* play.click(stay)
        yield* Deferred.succeed(answer, undefined)
        yield* play.expect(button("Save")).toHaveAttribute("data-loading", false)
        yield* play.expect(question).toHaveCount(0)
        yield* play.expect(pageQuestion).toHaveCount(0)
        expect(at()).toBe("/edit")
        history.go(-1)
        yield* play.click(discard)
        yield* play.expect(city).toHaveValue("London")
        expect(at()).toBe("/")
      }))

    it.effect("closes a dialog without touching the page under it", () =>
      Effect.gen(function*() {
        const play = yield* openNested
        yield* play.type(name, "Grace")
        yield* play.type(city, "Rome")
        yield* play.click(close)
        yield* play.click(discard)
        yield* play.expect(city).toHaveCount(0)
        yield* play.expect(name).toHaveValue("Grace")
        expect(yield* held).toBe(true)
      }))

    it.effect("doesn't discard a page that saves under the dialog", () =>
      Effect.gen(function*() {
        const play = yield* openNested
        yield* play.type(name, "Grace")
        yield* play.click(button("Save"))
        yield* play.type(city, "Rome")
        yield* play.click(button("List"))
        yield* play.click(discard)
        expect(at()).toBe("/edit")
        yield* play.expect(name).toHaveValue("Grace")
        yield* Deferred.fail(answer, refusal)
        yield* play.expect(pageQuestion).toHaveCount(1)
        expect(at()).toBe("/edit")
      }))
  })
}
