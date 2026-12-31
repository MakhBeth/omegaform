import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Home = Schema.Struct({ street: Schema.NonEmptyString, city: Schema.NonEmptyString })
  const Person = Schema.Struct({ name: Schema.NonEmptyString }).annotate({ title: "Person" })
  const Team = Schema.Struct({ people: Schema.Array(Person).check(Schema.isMinLength(2)) })
  const people = (...names: ReadonlyArray<string>) => ({ people: names.map((name) => ({ name })) })

  let close = () => Promise.resolve()
  afterEach(() => close())

  const mount = async (
    schema: Schema.Codec<unknown, unknown>,
    { initial, summary = true }: { readonly initial?: unknown; readonly summary?: boolean } = {}
  ) => {
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    close = async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      container.remove()
      close = () => Promise.resolve()
    }
    const { AutoGen, Errors, Form, Status } = OmegaForm.init().make("TeamForm", schema)
    const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        Form(h, {
          props: { initial },
          view: ({ root, submit }) =>
            root(h.form).children(
              AutoGen(h),
              summary ? Errors(h) : null,
              submit(h.button).children("Save"),
              Status(h)
            )
        })
    })
    await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))
  }

  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const group = (name: string) => page.getByRole("group", { name, exact: true })
  const textbox = (name: string) => page.getByRole("textbox", { name, exact: true })
  const add = button("Add another People")

  const press = async (target: ReturnType<typeof button>) => {
    const element = target.element()
    for (let step = 0; step < 60 && document.activeElement !== element; step++) await userEvent.tab()
    expect(document.activeElement).toBe(element)
    await userEvent.keyboard("{Enter}")
  }

  it("takes people to the first control of a struct they add, and back to Add when it goes", async () => {
    await mount(Schema.Struct({ address: Schema.NullOr(Home) }))
    await press(button("Add Address"))
    await expect.element(textbox("Street")).toHaveFocus()
    await press(button("Remove Address"))
    await expect.element(button("Add Address")).toHaveFocus()
  })

  it("takes people to the section of a struct without fields of its own", async () => {
    await mount(Schema.Struct({ place: Schema.NullOr(Schema.Struct({ geo: Schema.Struct({ lat: Schema.Finite }) })) }))
    await press(button("Add Place"))
    await expect.element(group("Place")).toHaveFocus()
    await userEvent.tab()
    await expect.element(button("Remove Place")).toHaveFocus()
    await userEvent.tab()
    await expect.element(textbox("Lat")).toHaveFocus()
  })

  it("keeps the focus in the row of the struct, after an earlier row goes", async () => {
    await mount(
      Schema.Struct({ people: Schema.Array(Schema.Struct({ address: Schema.NullOr(Home) })) }),
      { initial: { people: [{ address: null }, { address: null }, { address: null }] } }
    )
    await press(button("Remove People 1"))
    await press(group("People 2").getByRole("button", { name: "Add Address" }))
    await expect.element(group("People 2").getByRole("textbox", { name: "Street" })).toHaveFocus()
    await press(group("People 2").getByRole("button", { name: "Remove Address" }))
    await expect.element(group("People 2").getByRole("button", { name: "Add Address" })).toHaveFocus()
  })

  it("takes people to the first control of a new row", async () => {
    await mount(Team)
    await press(add)
    await expect.element(textbox("Name")).toHaveFocus()
  })

  it("takes people to the row in place of the one that goes, and to Add after the only one", async () => {
    await mount(Team, { initial: people("Ada", "Bob") })
    await press(button("Remove Person 1"))
    await expect.element(group("Person 1")).toHaveFocus()
    await expect.element(textbox("Name")).toHaveValue("Bob")
    await press(button("Remove Person 1"))
    await expect.element(add).toHaveFocus()
  })

  it("takes people to the row before when the last goes", async () => {
    await mount(Team, { initial: people("Ada", "Bob") })
    await press(button("Remove Person 2"))
    await expect.element(group("Person 1")).toHaveFocus()
  })

  it.each([
    ["without rows", people()],
    ["with a row", people("Ada")]
  ])("links the summary to Add another %s", async (_, initial) => {
    await mount(Team, { initial })
    await press(button("Save"))
    await expect.element(page.getByRole("alert")).toHaveFocus()
    await press(page.getByRole("link", { name: "People", exact: true }))
    await expect.element(add).toHaveFocus()
  })

  it("takes people to the first invalid control without a summary, or to Add another", async () => {
    await mount(Team, { initial: people("Ada", ""), summary: false })
    await press(button("Save"))
    await expect.element(textbox("Name").nth(1)).toHaveFocus()
    await close()
    await mount(Team, { summary: false })
    await press(button("Save"))
    await expect.element(add).toHaveFocus()
  })
}
