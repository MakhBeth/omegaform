import { Effect, Exit, Schema, Scope } from "effect"
import type { View } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const form = OmegaForm.init()
  const Person = Schema.Struct({
    name: Schema.NonEmptyString,
    phones: Schema.Array(Schema.Struct({ number: Schema.String }))
  })
  const Team = form.make(
    "TeamForm",
    Schema.Struct({ people: Schema.Array(Person).check(Schema.isMinLength(2)), note: Schema.NullOr(Schema.String) })
  )

  type Draw = (h: Html.H<unknown>) => View.Content<unknown>

  let close = () => Promise.resolve()
  afterEach(() => close())

  const mount = async (draw: Draw) => {
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    const before = close
    close = async () => {
      await before()
      await Effect.runPromise(Scope.close(scope, Exit.void))
      container.remove()
      close = () => Promise.resolve()
    }
    const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
      init: () => null,
      update: ($) => $.model,
      view: draw
    })
    await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))
    return container
  }

  const people = (...names: ReadonlyArray<string>) => names.map((name) => ({ name, phones: [] }))

  const team = (initial: ReadonlyArray<typeof Person.Encoded>, { key = "team", summary = true } = {}): Draw => (h) =>
    Team.Form(h, {
      key,
      props: { initial: { people: initial } },
      view: ({ array, clear, reset, root, submit }) => {
        const list = array("people")
        return root(h.form).children(
          list.rows.map((row) => {
            const phones = array(`${row.path}.phones`)
            return row.root(h.fieldset).children(
              row.title(h.legend).children(`Person ${row.index + 1}`),
              row.remove(h.button).children("Remove"),
              Team.Input(h, `${row.path}.name`),
              phones.rows.map((phone) =>
                phone.root(h.div).children(
                  phone.title(h.h3).children(`Phone ${row.index + 1}.${phone.index + 1}`),
                  Team.Input(h, `${phone.path}.number`),
                  phone.remove(h.button).children("Remove")
                )
              ),
              phones.add(h.button).children(`Add phone ${row.index + 1}`)
            )
          }),
          list.error(h.p),
          list.add(h.button).children("Add another person"),
          Team.Input(h, "note"),
          summary ? Team.Errors(h) : null,
          reset(h.button).children("Reset"),
          clear(h.button).children("Clear"),
          submit(h.button).children("Save"),
          Team.Status(h)
        )
      }
    })

  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const group = (name: string) => page.getByRole("group", { name, exact: true })
  const status = page.getByRole("status")
  const add = button("Add another person")

  const press = async (target: ReturnType<typeof button>) => {
    const element = target.element()
    for (let step = 0; step < 60 && document.activeElement !== element; step++) await userEvent.tab()
    expect(document.activeElement).toBe(element)
    await userEvent.keyboard("{Enter}")
  }

  it("takes people to the first control of a new row, not to its Remove", async () => {
    const container = await mount(team([]))
    await press(add)
    await expect.poll(() => container.querySelector("[name='people.0.name']") === document.activeElement).toBe(true)
    await expect.element(status).toMatchTextContent(/^$/)
  })

  it("takes people to the row in place of the one they took out", async () => {
    await mount(team(people("Ada", "Bob", "Cy")))
    await press(button("Remove Person 2"))
    await expect.element(group("Person 2")).toHaveFocus()
    await expect.element(status).toHaveTextContent("Row 2 removed, 2 left")
    await expect.element(page.getByRole("textbox", { name: "Name" }).nth(1)).toHaveValue("Cy")
  })

  it("takes people to the row that comes next, not to the last", async () => {
    await mount(team(people("Ada", "Bob", "Cy")))
    await press(button("Remove Person 1"))
    await expect.element(group("Person 1")).toHaveFocus()
    await expect.element(page.getByRole("textbox", { name: "Name" }).nth(0)).toHaveValue("Bob")
  })

  const Grid = form.make("GridForm", Schema.Struct({ lines: Schema.Array(Schema.Array(Schema.String)) }))

  it("takes people to the Add of a list in a list", async () => {
    await mount((h) =>
      Grid.Form(h, {
        props: { initial: { lines: [["a"]] } },
        view: ({ array, root }) =>
          root(h.form).children(
            array("lines").rows.map((line) => {
              const cells = array(line.path)
              return line.root(h.div).children(
                line.title(h.h3).children("Line"),
                cells.rows.map((cell) =>
                  cell.root(h.div).children(
                    cell.title(h.h4).children("Cell"),
                    Grid.Input(h, cell.path),
                    cell.remove(h.button).children("Remove")
                  )
                ),
                cells.add(h.button).children("Add cell")
              )
            })
          )
      })
    )
    await press(button("Remove Cell"))
    await expect.element(button("Add cell")).toHaveFocus()
  })

  it("takes people to the row before when the last goes", async () => {
    await mount(team(people("Ada", "Bob", "Cy")))
    await press(button("Remove Person 3"))
    await expect.element(group("Person 2")).toHaveFocus()
    await expect.element(status).toHaveTextContent("Row 3 removed, 2 left")
  })

  it("takes people to Add when the only row goes", async () => {
    await mount(team(people("Ada")))
    await press(button("Remove Person 1"))
    await expect.element(add).toHaveFocus()
    await expect.element(status).toHaveTextContent("Row 1 removed, 0 left")
  })

  it("stays in the list of a row, and announces the same words twice", async () => {
    const phones = [{ number: "1" }, { number: "2" }]
    await mount(team([{ name: "Ada", phones }, { name: "Bob", phones }]))
    await press(button("Remove Phone 1.1"))
    await expect.element(group("Phone 1.1")).toHaveFocus()
    await expect.element(status).toHaveTextContent("Row 1 removed, 1 left")
    const said = status.element().firstElementChild
    expect(said).not.toBeNull()
    await press(button("Remove Phone 2.1"))
    await expect.element(group("Phone 2.1")).toHaveFocus()
    await expect.element(status).toHaveTextContent("Row 1 removed, 1 left")
    expect(status.element().firstElementChild).not.toBe(said)
    await press(button("Remove Phone 2.1"))
    await expect.element(button("Add phone 2")).toHaveFocus()
  })

  it.each([
    ["an edit", async () => {
      await page.getByRole("textbox", { name: "Note (optional)" }).click()
      await userEvent.keyboard("x")
    }],
    ["a new row", () => press(add)],
    ["a submit", () => press(button("Save"))],
    ["a reset", () => press(button("Reset"))],
    ["a clear", () => press(button("Clear"))]
  ] as const)("stops saying which row went after %s", async (_, act) => {
    await mount(team(people("Ada", "Bob")))
    await press(button("Remove Person 1"))
    await expect.element(status).toHaveTextContent("Row 1 removed, 1 left")
    await act()
    await expect.element(status).toMatchTextContent(/^$/)
  })

  it("brings the rows back on reset", async () => {
    await mount(team(people("Ada", "Bob")))
    await press(button("Remove Person 1"))
    await press(button("Reset"))
    await expect.element(page.getByRole("textbox", { name: "Name" }).nth(0)).toHaveValue("Ada")
    await expect.element(group("Person 2")).toBeInTheDocument()
  })

  it("links the error of a list to its Add", async () => {
    await mount(team(people("Ada")))
    await press(button("Save"))
    await expect.element(page.getByRole("alert")).toHaveFocus()
    const link = page.getByRole("link", { name: "People", exact: true })
    await expect.element(link).toHaveAttribute("href", `#${add.element().id}`)
    await userEvent.tab()
    await expect.element(link).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect.element(add).toHaveFocus()
    await expect.element(add).toHaveAccessibleDescription("Add 1 more. You need at least 2")
  })

  it("takes people to Add without a summary, but to an invalid control first", async () => {
    await mount(team([], { summary: false }))
    await press(button("Save"))
    await expect.element(add).toHaveFocus()
    await close()
    const container = await mount(team(people("", "Bob"), { summary: false }))
    await press(button("Save"))
    await expect.poll(() => container.querySelector("[name='people.0.name']") === document.activeElement).toBe(true)
  })

  const Pets = form.make(
    "PetsForm",
    Schema.Struct({
      pets: Schema.Array(Schema.Struct({ size: Schema.Literals(["S", "M"]) })),
      tags: Schema.Array(Schema.String)
    })
  )

  it("takes people to the first radio, and to a row that has no controls", async () => {
    await mount((h) =>
      Pets.Form(h, {
        view: ({ array, root }) => {
          const [pets, tags] = [array("pets"), array("tags")]
          return root(h.form).children(
            pets.rows.map((row) => row.root(h.div).children(Pets.Input(h, `${row.path}.size`))),
            pets.add(h.button).children("Add pet"),
            tags.rows.map((row) =>
              row.root(h.div).children(row.title(h.h3).children("Tag"), row.remove(h.button).children("Remove"))
            ),
            tags.add(h.button).children("Add tag")
          )
        }
      })
    )
    await press(button("Add pet"))
    await expect.element(page.getByRole("radio", { name: "S" })).toHaveFocus()
    await press(button("Add tag"))
    await expect.element(group("Tag")).toHaveFocus()
  })

  it("keeps the focus and the link in their own form when two have the same list", async () => {
    const container = await mount((h) =>
      h.div(team(people("Ada"), { key: "first" })(h), team(people("Bob"), { key: "second" })(h))
    )
    const [first, second] = container.querySelectorAll("form")
    if (first === undefined || second === undefined) throw new Error("no forms")
    const own = (form: HTMLFormElement, text: string) =>
      [...form.querySelectorAll("button")].find((element) => element.textContent === text)
    own(second, "Save")?.focus()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => second.querySelector("[role=alert]") === document.activeElement).toBe(true)
    await userEvent.tab()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => document.activeElement).toBe(own(second, "Add another person"))
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => second.querySelector("[name='people.1.name']") === document.activeElement).toBe(true)
    expect(first.querySelector("[name='people.1.name']")).toBeNull()
  })

  const Invites = form.make(
    "InvitesForm",
    Schema.Struct({ emails: Schema.Array(Schema.String.check(Schema.isPattern(/@/))) })
  )

  it.each(["Remove Guest 1", "Add guest"])("takes one click on %s, also from a field that shows its error on leaving", async (name) => {
    await mount((h) =>
      Invites.Form(h, {
        props: { initial: { emails: [""] } },
        view: ({ array, root }) => {
          const emails = array("emails")
          return root(h.form).children(
            emails.rows.map((row) =>
              row.root(h.div).children(
                row.title(h.h3).children(`Guest ${row.index + 1}`),
                Invites.Input(h, row.path, { label: "Email", validateOnBlur: true }),
                row.remove(h.button).children("Remove")
              )
            ),
            emails.add(h.button).children("Add guest")
          )
        }
      })
    )
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "ada")
    await userEvent.click(button(name), { delay: 200 })
    await expect.poll(() => document.querySelectorAll("[data-omega-form=row]").length).toBe(name === "Add guest" ? 2 : 0)
  })
}
