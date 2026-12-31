import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { Route, type Router, UiSchema } from "effect/ui"
import { BrowserHost, BrowserRouter, Html, HtmlHydrate, HtmlServer } from "effect/ui/html"
import { AlertDialog } from "effect/ui/kit"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

/** The same in a browser. */
export const tests = ({ OmegaForm }: Subject) => {
  const Profile = Schema.Struct({ name: Schema.NonEmptyString, city: Schema.NonEmptyString })
  const ProfileForm = OmegaForm.init().make("ProfileForm", Profile)

  const AppRoute = Route.union({ Edit: Route.make("/"), List: Route.make("/list") })
  const Message = UiSchema.TaggedEnum({ AskedToClose: {}, Closed: {}, Stayed: {} })

  const EditPage = Html.component({
    name: "EditPage",
    model: Schema.Literals(["open", "closing", "closed"]),
    message: Message
  }).make({
    init: () => "open",
    update: { AskedToClose: () => "closing", Closed: () => "closed", Stayed: () => "open" },
    view: (h, state) =>
      h.div(
        h.a.attr("href", "#/list").children("List"),
        h.button.on("click", Message.AskedToClose()).children("Close"),
        state === "closed"
          ? null
          : OmegaForm.Leaving(h, {
              props: { closing: state === "closing" },
              onEmit: { Closed: () => Message.Closed(), Stayed: () => Message.Stayed() },
              view: ({ asking, discard, question, stay }) =>
                h.div(
                  ProfileForm.Form(h, {
                    props: { initial: { name: "Ada", city: "London" } },
                    view: ({ root }) =>
                      root(h.form).children(ProfileForm.Input(h, "name"), ProfileForm.Input(h, "city"))
                  }),
                  AlertDialog(h, {
                    props: { open: asking },
                    view: (dialog) =>
                      h.div(
                        dialog.portal(h.div)?.children(
                          question(dialog.popup(h.div)).children(
                            dialog.title(h.h2).children("Leave without saving?"),
                            stay(h.button).children("Stay"),
                            discard(h.button).children("Discard")
                          )
                        )
                      )
                  })
                )
            })
      )
  })

  const scopes: Array<Scope.Closeable> = []

  const mount = async (router?: Layer.Layer<Router.Services>) => {
    const container = document.body.appendChild(document.createElement("div"))
    const scope = Scope.makeUnsafe()
    scopes.push(scope)
    const mounted = BrowserHost.mountEffect(EditPage, {}, container)
    await Effect.runPromise(
      (router === undefined ? mounted : Effect.flatMap(Layer.build(router), (built) => Effect.provide(mounted, built)))
        .pipe(Scope.provide(scope))
    )
  }

  afterEach(async () => {
    for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void))
    document.body.replaceChildren()
    location.hash = ""
  })

  const city = page.getByRole("textbox", { name: "City" })
  const question = page.getByRole("alertdialog")

  const warnsOnUnload = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }))

  it("lets the browser ask on closing the tab, without a router", async () => {
    await mount()
    expect(warnsOnUnload()).toBe(false)
    await userEvent.fill(city, "Rome")
    expect(warnsOnUnload()).toBe(true)
    await userEvent.fill(city, "London")
    expect(warnsOnUnload()).toBe(false)
    await userEvent.fill(city, "Rome")
    await userEvent.click(page.getByRole("button", { name: "Close" }))
    await userEvent.click(page.getByRole("button", { name: "Discard" }))
    await expect.element(city).not.toBeInTheDocument()
    expect(warnsOnUnload()).toBe(false)
  })

  it.each(["Stay", "Escape"])("gives the focus back to the field people were in: %s", async (way) => {
    await mount()
    await userEvent.fill(city, "Rome")
    await userEvent.click(page.getByRole("button", { name: "Close" }))
    // The dialog takes the focus a frame after it opens.
    await expect.element(page.getByRole("button", { name: "Stay" })).toHaveFocus()
    if (way === "Escape") await userEvent.keyboard("{Escape}")
    else await userEvent.click(page.getByRole("button", { name: "Stay" }))
    await expect.element(question).not.toBeInTheDocument()
    await expect.element(city).toHaveFocus()
    await expect.element(city).toHaveValue("Rome")
  })

  it("holds a link and the tab with the browser's router", async () => {
    await mount(BrowserRouter.layerHash({ routes: AppRoute }))
    await userEvent.fill(city, "Rome")
    expect(warnsOnUnload()).toBe(true)
    await userEvent.click(page.getByRole("link", { name: "List" }))
    await expect.element(question).toBeVisible()
    expect(location.hash).not.toBe("#/list")
    await userEvent.click(page.getByRole("button", { name: "Discard" }))
    await expect.poll(() => location.hash).toBe("#/list")
    expect(warnsOnUnload()).toBe(false)
  })

  let startedOn = ""

  const Start = Html.component({ name: "Start", model: Schema.String, message: Schema.Never }).make({
    init: () => startedOn,
    update: ($) => $.model,
    view: (h, place) => h.p(`Started on ${place}`)
  })

  const ServedPage = Html.component({ name: "ServedPage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => OmegaForm.Leaving(h, { view: () => h.div(Start(h, {})) })
  })

  it("lets the browser take over the page of the server under it", async () => {
    startedOn = "the server"
    const { html, state } = await Effect.runPromise(HtmlServer.renderToHtml(ServedPage, {}))
    const container = document.body.appendChild(document.createElement("div"))
    container.innerHTML = html
    startedOn = "the client"
    const scope = Scope.makeUnsafe()
    await Effect.runPromise(HtmlHydrate.hydrateEffect(ServedPage, {}, container, state).pipe(Scope.provide(scope)))
    await expect.element(page.getByText("Started on the server")).toBeVisible()
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  })
}
