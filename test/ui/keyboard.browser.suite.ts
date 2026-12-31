import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { type Locator, page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Profile = Schema.Struct({
    name: Schema.String.check(Schema.isMinLength(5)),
    email: Schema.String.annotate({ format: "email" }),
    password: Schema.String,
    bio: Schema.String,
    phone: Schema.String.check(Schema.isMinLength(10)),
    website: Schema.String,
    search: Schema.String,
    color: Schema.String,
    guests: Schema.Int,
    volume: Schema.Finite,
    news: Schema.Boolean,
    meals: Schema.Literals(["Lunch", "Dinner"]),
    extras: Schema.Array(Schema.Literals(["Wifi", "Parking"])),
    room: Schema.Literals(["Single", "Double"]),
    days: Schema.Array(Schema.Literals(["Monday", "Tuesday"])),
    country: Schema.Literals(["Italy", "Germany"]),
    visited: Schema.Array(Schema.Literals(["Italy", "Germany"])),
    score: Schema.Number.check(Schema.isGreaterThanOrEqualTo(4))
  })
  const ProfileForm = OmegaForm.init({ inputs: { rating } }).make("ProfileForm", Profile)

  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      ProfileForm.Form(h, {
        view: ({ root, submit }) =>
          root(h.form).children(
            ProfileForm.Input(h, "name"),
            ProfileForm.Input(h, "email"),
            ProfileForm.Input(h, "password", { kind: "password" }),
            ProfileForm.Input(h, "bio", { kind: "textarea" }),
            ProfileForm.Input(h, "phone", { kind: "tel" }),
            ProfileForm.Input(h, "website", { kind: "url" }),
            ProfileForm.Input(h, "search", { kind: "search" }),
            ProfileForm.Input(h, "color", { kind: "color" }),
            ProfileForm.Input(h, "guests"),
            ProfileForm.Input(h, "volume", { kind: "range" }),
            ProfileForm.Input(h, "news"),
            ProfileForm.Input(h, "meals"),
            ProfileForm.Input(h, "extras"),
            ProfileForm.Input(h, "room", { kind: "select" }),
            ProfileForm.Input(h, "days", { kind: "multiple" }),
            ProfileForm.Input(h, "country", { kind: "autocomplete" }),
            ProfileForm.Input(h, "visited", { kind: "autocompletemultiple" }),
            ProfileForm.Input(h, "score", { kind: "rating" }),
            ProfileForm.Errors(h),
            submit(h.button).children("Save")
          )
      })
  })

  let close = () => Promise.resolve()
  afterEach(() => close())

  const tabTo = async (target: Locator) => {
    await userEvent.tab()
    await expect.element(target).toHaveFocus()
  }

  it("reaches everything with the keyboard", async () => {
    const before = document.createElement("button")
    const container = document.createElement("div")
    document.body.append(before, container)
    const scope = Scope.makeUnsafe()
    close = async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      before.remove()
      container.remove()
    }
    await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))

    const name = page.getByLabelText("Name")
    const texts = [
      [name, "Ada"],
      [page.getByLabelText("Email (optional)"), "ada@example.com"],
      [page.getByLabelText("Password (optional)"), "secret"],
      [page.getByLabelText("Bio (optional)"), "Hello"],
      [page.getByLabelText("Phone"), "123"],
      [page.getByLabelText("Website (optional)"), "https://example.com"],
      [page.getByLabelText("Search (optional)"), "forms"]
    ] as const
    const radio = (label: string) => page.getByRole("radio", { name: label })
    const save = page.getByRole("button", { name: "Save" })
    const summary = page.getByRole("alert")
    const link = (label: string) => page.getByRole("link", { name: label })

    await expect.element(name).toBeInTheDocument()
    before.focus()
    for (const [control, text] of texts) {
      await tabTo(control)
      await userEvent.keyboard(text)
      await expect.element(control).toHaveValue(text)
    }
    await tabTo(page.getByLabelText("Color (optional)"))
    const guests = page.getByRole("textbox", { name: "Guests" })
    await tabTo(guests)
    await userEvent.keyboard("{ArrowUp}{ArrowUp}")
    await expect.element(guests).toHaveValue("2")
    await userEvent.keyboard("{ArrowDown}")
    await expect.element(guests).toHaveValue("1")
    const volume = page.getByRole("slider", { name: "Volume" })
    await tabTo(volume)
    await userEvent.keyboard("{ArrowRight}")
    await expect.element(volume).toHaveValue("51")
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}")
    await expect.element(volume).toHaveValue("49")
    const news = page.getByRole("checkbox", { name: "News" })
    await tabTo(news)
    await userEvent.keyboard(" ")
    await expect.element(news).toBeChecked()
    await tabTo(radio("Lunch"))
    await userEvent.keyboard("{ArrowDown}")
    await expect.element(radio("Dinner")).toBeChecked()
    await tabTo(page.getByRole("checkbox", { name: "Wifi" }))
    await tabTo(page.getByRole("checkbox", { name: "Parking" }))
    await userEvent.keyboard(" ")
    await expect.element(page.getByRole("checkbox", { name: "Parking" })).toBeChecked()
    const room = page.getByRole("combobox", { name: "Room" })
    await tabTo(room)
    await userEvent.keyboard("D")
    await expect.element(room).toHaveDisplayValue("Double")
    const days = page.getByRole("combobox", { name: "Days (optional)" })
    await tabTo(days)
    await userEvent.keyboard("{Enter}")
    await expect.element(page.getByRole("option", { name: "Monday" })).toHaveFocus()
    await userEvent.keyboard("{Enter}{Escape}")
    await expect.element(days).toHaveFocus()
    await expect.element(days).toHaveTextContent("Monday▾")
    const country = page.getByRole("combobox", { name: "Country" })
    await tabTo(country)
    await userEvent.keyboard("{ArrowDown}{Enter}")
    await expect.element(country).toHaveValue("Italy")
    const visited = page.getByRole("combobox", { name: "Visited (optional)" })
    await tabTo(visited)
    await userEvent.keyboard("ger{Enter}")
    await expect.element(page.getByRole("button", { name: "Remove Germany" })).toBeVisible()
    await tabTo(radio("1 star"))
    await userEvent.keyboard(" ")
    await expect.element(radio("1 star")).toBeChecked()
    await userEvent.keyboard("{ArrowRight}")
    await expect.element(radio("2 stars")).toHaveFocus()
    await expect.element(radio("2 stars")).toBeChecked()
    await tabTo(save)

    await userEvent.keyboard("{Enter}")
    await expect.element(summary).toHaveFocus()
    await tabTo(link("Name"))
    await tabTo(link("Phone"))
    await tabTo(link("Score"))
    await tabTo(save)
    await userEvent.tab({ shift: true })
    await userEvent.tab({ shift: true })
    await userEvent.tab({ shift: true })
    await expect.element(link("Name")).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect.element(name).toHaveFocus()

    await userEvent.keyboard("{Enter}")
    await expect.element(summary).toHaveFocus()
    await tabTo(link("Name"))
    await tabTo(link("Phone"))
    await tabTo(link("Score"))
    await userEvent.keyboard("{Enter}")
    await expect.element(page.getByRole("radiogroup", { name: "Score" })).toHaveFocus()
  })

  it("fills in a date and a time, and submits them", async () => {
    const VisitForm = OmegaForm.init().make(
      "VisitForm",
      Schema.Struct({ born: Schema.DateFromString, at: Schema.NonEmptyString })
    )
    const Visit = Html.component({ name: "Visit", model: Schema.String, message: Schema.String }).make({
      init: () => "",
      update: (_, saved) => saved,
      view: (h, saved) =>
        VisitForm.Form(h, {
          onEmit: { Submitted: ({ value: { at, born } }) => `${born.toISOString()} ${at}` },
          view: ({ root, submit }) =>
            root(h.form).children(
              VisitForm.Input(h, "born"),
              VisitForm.Input(h, "at", { kind: "time" }),
              submit(h.button).children("Save"),
              h.p(saved)
            )
        })
    })
    const before = document.createElement("button")
    const container = document.createElement("div")
    document.body.append(before, container)
    const scope = Scope.makeUnsafe()
    close = async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      before.remove()
      container.remove()
    }
    await Effect.runPromise(BrowserHost.mountEffect(Visit, {}, container).pipe(Scope.provide(scope)))

    const texts = { Day: "5", Month: "3", Year: "2026", At: "2.30pm" }
    await expect.element(page.getByRole("textbox", { name: "Day" })).toBeInTheDocument()
    before.focus()
    for (const [name, text] of Object.entries(texts)) {
      await tabTo(page.getByRole("textbox", { name }))
      await userEvent.keyboard(text)
    }
    await tabTo(page.getByRole("button", { name: "Save" }))
    await expect.element(page.getByRole("status")).toHaveTextContent("14:30")
    await userEvent.keyboard("{Enter}")
    await expect.element(page.getByText("2026-03-05T00:00:00.000Z 14:30")).toBeVisible()
  })
}
