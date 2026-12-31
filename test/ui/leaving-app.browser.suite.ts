import { Deferred, Effect, Exit, Layer, Schema, Scope } from "effect"
import { Command, Route, Router, UiSchema, type View } from "effect/ui"
import { BrowserHost, BrowserRouter, Html } from "effect/ui/html"
import { AlertDialog } from "effect/ui/kit"
import { afterEach, beforeEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

/** One `Leaving` around a whole app. */
export const tests = ({ OmegaForm }: Subject) => {
  // One `Leaving` around the pages of an app. The pages don't know about it.

  let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()
  class Save extends Command.Service<Save>()("Save", { error: OmegaForm.Rejected }) {
    static readonly layer = this.toLayer(() => Effect.suspend(() => Deferred.await(answer)))
  }

  const drawn = { app: 0, layout: 0, page: 0 }

  const form = OmegaForm.init()
  const Profile = Schema.Struct({ name: Schema.NonEmptyString, city: Schema.NonEmptyString })
  const ProfileForm = form.make("ProfileForm", Profile, { save: () => Save.make() })
  const NoteForm = form.make("NoteForm", Schema.Struct({ note: Schema.NonEmptyString }))
  const SearchForm = form.make("SearchForm", Schema.Struct({ search: Schema.NonEmptyString }))

  const AppRoute = Route.union({
    Profile: Route.make("/"),
    Notes: Route.make("/notes"),
    Panel: Route.make("/panel")
  })

  const still = { model: Schema.Null, message: Schema.Never } as const

  const drawProfile = <M>(h: Html.H<M>) =>
    ProfileForm.Form(h, {
      props: { initial: { name: "Ada", city: "London" } },
      view: ({ root, submit }) =>
        root(h.form).children(
          ProfileForm.Input(h, "name"),
          ProfileForm.Input(h, "city"),
          submit(h.button).children("Save")
        )
    })

  const drawNote = <M>(h: Html.H<M>) =>
    NoteForm.Form(h, {
      props: { initial: { note: "Hello" } },
      view: ({ root }) => root(h.form).children(NoteForm.Input(h, "note"))
    })

  const ProfilePage = Html.component({ ...still, name: "ProfilePage" }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      drawn.page++
      return h.main(h.h1("Profile"), drawProfile(h))
    }
  })

  const NotesPage = Html.component({ ...still, name: "NotesPage" }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.main(h.h1("Notes"), drawProfile(h), drawNote(h))
  })

  interface Asking {
    readonly parts: OmegaForm.LeavingParts
  }

  /** The question, in one place: the layout draws it, and a dialog that holds a form does too. */
  const drawQuestion = <M>(h: Html.H<M>, { parts: { asking, discard, question, stay } }: Asking) =>
    AlertDialog(h, {
      props: { open: asking },
      view: (dialog) =>
        h.div(
          dialog.portal(h.div)?.children(
            question(dialog.popup(h.div)).children(
              dialog.title(h.h2).children("Leave without saving?"),
              stay(h.button).children("Keep editing"),
              discard(h.button).children("Discard changes")
            )
          )
        )
    })

  const PanelMessage = UiSchema.TaggedEnum({ Toggled: {}, AskedToClose: {}, Closed: {}, Stayed: {} })

  const PanelPage = Html.component({
    name: "PanelPage",
    model: Schema.Struct({ profile: Schema.Boolean, dialog: Schema.Literals(["open", "closing", "closed"]) }),
    message: PanelMessage
  }).make({
    init: () => ({ profile: false, dialog: "closed" }),
    update: {
      Toggled: ($) => $.evolve({ profile: !$.model.profile }),
      AskedToClose: ($) => $.evolve({ dialog: $.model.dialog === "closed" ? "open" : "closing" }),
      Closed: ($) => $.evolve({ dialog: "closed" }),
      Stayed: ($) => $.evolve({ dialog: "open" })
    },
    view: (h, { dialog, profile }) =>
      h.main(
        h.h1("Panel"),
        h.button.on("click", PanelMessage.Toggled()).children("Toggle profile"),
        h.button.on("click", PanelMessage.AskedToClose()).children("Toggle note"),
        profile ? drawProfile(h) : null,
        dialog === "closed"
          ? null
          : OmegaForm.Leaving(h, {
              props: { closing: dialog === "closing" },
              onEmit: { Closed: () => PanelMessage.Closed(), Stayed: () => PanelMessage.Stayed() },
              view: (parts) => h.div(drawNote(h), drawQuestion(h, { parts }))
            })
      )
  })

  const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } })

  const App = Html.component({
    name: "App",
    props: Schema.Struct({ route: AppRoute }),
    model: AppRoute,
    message: AppMessage
  }).make({
    init: ($) => $.props.route,
    update: (_, { route }) => route,
    subscriptions: ({ model }) => [
      Router.subscription(AppRoute, model, (route) => AppMessage.ChangedRoute({ route }))
    ],
    view: (h, route) => {
      drawn.app++
      return OmegaForm.Leaving(h, {
        view: (parts) => {
          drawn.layout++
          return h.div(
            h.nav(
              h.a.attr("href", "#/").children("Profile"),
              h.a.attr("href", "#/notes").children("Notes"),
              h.a.attr("href", "#/panel").children("Panel")
            ),
            SearchForm.Form(h, {
              props: { askBeforeLeaving: false },
              view: ({ root }) => root(h.form).children(SearchForm.Input(h, "search"))
            }),
            AppRoute.match(route, {
              Profile: () => ProfilePage(h, {}),
              Notes: () => NotesPage(h, {}),
              Panel: () => PanelPage(h, {})
            }) as View.Content<never>,
            drawQuestion(h, { parts })
          )
        }
      })
    }
  })

  let scope = Scope.makeUnsafe()

  beforeEach(async () => {
    answer = Deferred.makeUnsafe()
    location.hash = "#/"
    scope = Scope.makeUnsafe()
    const container = document.body.appendChild(document.createElement("div"))
    const layers = Layer.merge(BrowserRouter.layerHash({ routes: AppRoute }), Save.layer)
    await Effect.runPromise(
      Effect.flatMap(Layer.build(layers), (built) =>
        Effect.provide(BrowserHost.mountEffect(App, Router.props(AppRoute), container), built)
      ).pipe(Scope.provide(scope))
    )
  })

  afterEach(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    document.body.replaceChildren()
  })

  const field = (name: string) => page.getByRole("textbox", { name })
  const press = (name: string) => userEvent.click(page.getByRole("button", { name }))
  const follow = (name: string) => userEvent.click(page.getByRole("link", { name }))
  const question = page.getByRole("alertdialog")
  const isOn = (name: string) => expect.element(page.getByRole("heading", { level: 1, name })).toBeVisible()
  const warnsOnUnload = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
  const asks = async () => {
    await expect.element(question).toBeVisible()
    expect(question.elements()).toHaveLength(1)
  }

  it("asks once for a changed form of any page, and not again after a discard", async () => {
    await follow("Notes")
    await isOn("Notes")
    await userEvent.fill(field("City"), "Rome")
    await userEvent.fill(field("Note"), "Bye")
    expect(warnsOnUnload()).toBe(true)
    await follow("Panel")
    await asks()
    await press("Discard changes")
    await isOn("Panel")
    expect(warnsOnUnload()).toBe(false)
    await follow("Profile")
    await isOn("Profile")
    await expect.element(question).not.toBeInTheDocument()
  })

  it("gives the focus back to the field, from a question in the layout", async () => {
    await userEvent.fill(field("City"), "Rome")
    await follow("Notes")
    await asks()
    await press("Keep editing")
    await expect.element(field("City")).toHaveFocus()
    await expect.element(field("City")).toHaveValue("Rome")
    await isOn("Profile")
  })

  it("waits for the save of a page", async () => {
    await userEvent.fill(field("City"), "Rome")
    await press("Save")
    await follow("Notes")
    await expect.element(question).not.toBeInTheDocument()
    await isOn("Profile")
    await Effect.runPromise(Deferred.succeed(answer, undefined))
    await isOn("Notes")
    await follow("Panel")
    await isOn("Panel")
  })

  it("asks when the save of a page is refused", async () => {
    await userEvent.fill(field("City"), "Rome")
    await press("Save")
    await follow("Notes")
    const errors = [{ path: "city", message: "Unknown city" }]
    await Effect.runPromise(Deferred.fail(answer, new OmegaForm.Rejected({ errors })))
    await asks()
    await isOn("Profile")
  })

  it("hears a form that appears later, and forgets one that disappears", async () => {
    await follow("Panel")
    await press("Toggle profile")
    await userEvent.fill(field("City"), "Rome")
    expect(warnsOnUnload()).toBe(true)
    await press("Toggle profile")
    expect(warnsOnUnload()).toBe(false)
    await follow("Profile")
    await isOn("Profile")
  })

  it("asks once with a dialog over the page, and closes only the dialog", async () => {
    await follow("Panel")
    await press("Toggle profile")
    await press("Toggle note")
    await userEvent.fill(field("City"), "Rome")
    await userEvent.fill(field("Note"), "Bye")
    await press("Toggle note")
    await asks()
    await press("Discard changes")
    await expect.element(field("Note")).not.toBeInTheDocument()
    await expect.element(field("City")).toHaveValue("Rome")
    await press("Toggle note")
    await userEvent.fill(field("Note"), "Bye")
    await follow("Notes")
    await asks()
    await press("Discard changes")
    await isOn("Notes")
    await expect.element(question).not.toBeInTheDocument()
  })

  it("lets people go from a search, and a discard leaves it alone", async () => {
    await userEvent.fill(field("Search"), "Grace")
    expect(warnsOnUnload()).toBe(false)
    await follow("Notes")
    await isOn("Notes")
    await userEvent.fill(field("City"), "Rome")
    await follow("Panel")
    await press("Discard changes")
    await isOn("Panel")
    await expect.element(field("Search")).toHaveValue("Grace")
  })

  it("draws the app again when the first change comes, not on each key", async () => {
    await userEvent.fill(field("City"), "R")
    const before = { ...drawn }
    await userEvent.type(field("City"), "omeRome")
    await expect.element(field("City")).toHaveValue("RomeRome")
    expect(drawn).toEqual(before)
  })
}
