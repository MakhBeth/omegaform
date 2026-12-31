import { Effect, Exit, Schema, Scope } from "effect"
import { Command, UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import * as Form from "../../src/form/form.ts"
import * as Input from "../../src/form/input.ts"
import { plain } from "../../src/core/form/json.ts"
import * as Messages from "../../src/form/messages.ts"
import { date } from "../../src/form/date.ts"
import { email } from "../../src/form/email.ts"
import { withHydration } from "../../src/form/hydration.ts"
import { number } from "../../src/form/number.ts"
import * as Rows from "../../src/form/rows.ts"
import * as Save from "../../src/form/save.ts"

const Contact = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  email: Schema.NonEmptyString,
  nick: Schema.optional(Schema.String),
  guests: Schema.Finite
})

const saveIt = (value: typeof Contact.Type) =>
  Command.make("SaveIt", {}, () =>
    (value.name === "Taken"
      ? Effect.fail({ errors: [{ path: "name", message: "This name is taken" }] })
      : Effect.succeed(`${value.name} ${value.guests}`)) as never).make()

const ContactForm = withHydration(Save.withSave(
  Messages.withMessages(Form.make("ContactForm", Contact), Messages.english),
  saveIt as never
))

const Message = UiSchema.TaggedEnum({ Saved: { text: Schema.String } })

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ initial: Schema.optional(Schema.Unknown) }),
  model: Schema.String,
  message: Message
}).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h, saved) =>
    h.main(
      ContactForm(h, {
        props: { initial: h.props.initial as never },
        onEmit: { Submitted: ({ value }) => Message.Saved({ text: typeof value === "string" ? value : "" }) },
        view: (form) =>
          form.root(h.form).children(
            Input.text(form, "name"),
            email(form, "email"),
            Input.text(form, "nick"),
            number(form, "guests"),
            form.submit(h.button).children("Send")
          )
      }),
      h.output.attr("aria-label", "Saved").children(saved)
    )
})

const scopes: Array<Scope.Closeable> = []
const containers: Array<Element> = []

afterEach(async () => {
  for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void))
  for (const container of containers.splice(0)) container.remove()
})

const place = () => {
  const container = document.body.appendChild(document.createElement("div"))
  containers.push(container)
  return container
}

const scoped = async <A>(effect: Effect.Effect<A, unknown, Scope.Scope>) => {
  const scope = Scope.makeUnsafe()
  scopes.push(scope)
  return Effect.runPromise(Effect.provideService(effect, Scope.Scope, scope))
}

const mount = () => scoped(BrowserHost.mountEffect(Page, {}, place()))

/** The page as the server sends it, and a function that runs its code. */
const served = async (initial?: unknown) => {
  const { html, state } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { initial }))
  const container = place()
  container.innerHTML = html
  const sent = JSON.parse(HtmlServer.serializeState(state)) as typeof state
  return {
    form: container.querySelector("form")!,
    wake: async () => {
      const root = await scoped(HtmlHydrate.hydrateEffect(Page, {}, container, sent))
      await Effect.runPromise(root.adopted)
    }
  }
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true })
const send = () => userEvent.click(page.getByRole("button", { name: "Send" }))

it("is filled in, corrected and saved", async () => {
  await mount()
  await userEvent.fill(field("Name"), "A")
  await send()
  await expect.element(field("Name")).toHaveFocus()
  await expect.element(field("Name")).toHaveAccessibleDescription("Enter at least 2 characters")
  await userEvent.type(field("Name"), "Ada")
  await expect.element(field("Name")).toHaveValue("Ada")
  await expect.element(field("Name")).not.toHaveAttribute("aria-invalid")
  await userEvent.fill(field("Email"), "a@b.c")
  await userEvent.fill(field("Guests"), "1,")
  await send()
  await expect.element(field("Guests")).toHaveFocus()
  await expect.element(field("Guests")).toHaveValue("1,")
  await userEvent.fill(field("Guests"), "1,5")
  await send()
  await expect.element(page.getByRole("status", { name: "Saved" })).toHaveTextContent("Ada 1.5")
})

it("focuses what a save refuses", async () => {
  await mount()
  await userEvent.fill(field("Name"), "Taken")
  await userEvent.fill(field("Email"), "a@b.c")
  await userEvent.fill(field("Guests"), "3")
  await send()
  await expect.element(field("Name")).toHaveAccessibleDescription("This name is taken")
  await expect.element(field("Name")).toHaveFocus()
})

it("takes dates, big numbers and nothing along, and draws itself anew for what JSON can't say", async () => {
  const codec = Schema.toCodecJson(plain<unknown>())
  const [encode, decode] = [Schema.encodeUnknownSync(codec), Schema.decodeUnknownSync(codec)]
  const state = { a: undefined, b: [undefined, null, 1n], c: new Date(0), d: { e: "~", f: 1.5, g: true } }
  expect(decode(JSON.parse(JSON.stringify(encode(state))))).toStrictEqual(state)
  for (const value of [new File([], "a"), () => 1, Number.NaN, { "~": "" }]) expect(() => encode({ value })).toThrow()
})

it("goes on from what the server drew, with what people typed before the code ran", async () => {
  const { form, wake } = await served({ name: "Ada", nick: undefined })
  const name = field("Name").element()
  await expect.element(field("Name")).toHaveValue("Ada")
  await userEvent.fill(field("Guests"), "1,50")
  await userEvent.fill(field("Email"), "a@b.c")
  await wake()
  expect(form.isConnected).toBe(true)
  expect(field("Name").element()).toBe(name)
  expect(document.activeElement).toBe(field("Email").element())
  await expect.element(field("Guests")).toHaveValue("1,50")
  await send()
  await expect.element(page.getByRole("status", { name: "Saved" })).toHaveTextContent("Ada 1.5")
})

const Phone = Schema.Struct({ number: Schema.Finite })
const Person = Schema.Struct({ name: Schema.NonEmptyString, phones: Schema.Array(Phone) })
const Team = Schema.Struct({
  people: Schema.Array(Person).check(Schema.isMinLength(2)),
  since: Schema.DateFromString.check(Schema.isGreaterThanOrEqualToDate(new Date("2020-01-01T00:00:00.000Z")))
})
const TeamForm = Save.withSave(
  Messages.withMessages(Form.make("TeamForm", Team), Messages.english),
  ((value: typeof Team.Type) =>
    Command.make("SaveTeam", {}, () =>
      (value.people[1]?.name === "Taken"
        ? Effect.fail({ errors: [{ path: "people.1.name", message: "This name is taken" }] })
        : Effect.succeed(`${value.people.map(({ name }) => name).join()} ${value.since.toISOString()}`)) as never).make()) as never
)

const TeamPage = Html.component({
  name: "TeamPage",
  props: Schema.Struct({ initial: Schema.optional(Schema.Unknown) }),
  model: Schema.String,
  message: Message
}).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h, saved) =>
    h.main(
      TeamForm(h, {
        props: { initial: h.props.initial as never },
        onEmit: { Submitted: ({ value }) => Message.Saved({ text: typeof value === "string" ? value : "" }) },
        view: (form) => {
          const people = Rows.make(form, "people")
          return form.root(h.form).children(
            people.rows.map((person) => {
              const phones = Rows.make(form, `${person.path}.phones`)
              return person.root(h.fieldset).children(
                person.title(h.legend).children(`Person ${person.index + 1}`),
                Input.text(form, `${person.path}.name`),
                phones.rows.map((phone) =>
                  phone.root(h.div).children(
                    phone.title(h.h3).children(`Phone ${person.index + 1}.${phone.index + 1}`),
                    number(form, `${phone.path}.number`),
                    phone.remove(h.button).children("Remove")
                  )
                ),
                phones.add(h.button).children(`Add phone ${person.index + 1}`),
                person.remove(h.button).children("Remove")
              )
            }),
            people.error(h.p),
            people.add(h.button).children("Add person"),
            date(form, "since", { validateOnBlur: true }),
            form.submit(h.button).children("Send"),
            h.output.attr("aria-label", "Saved").children(saved)
          )
        }
      })
    )
})

const team = (initial?: unknown) => scoped(BrowserHost.mountEffect(TeamPage, { initial }, place()))
const people = (...names: ReadonlyArray<string>) => names.map((name) => ({ name, phones: [] }))
const button = (name: string) => page.getByRole("button", { name, exact: true })
const group = (name: string) => page.getByRole("group", { name, exact: true })
const nameOf = (index: number) => page.getByRole("textbox", { name: "Name", exact: true }).nth(index)

it("adds a row, and takes people to its first control", async () => {
  await team({ people: [] })
  await userEvent.click(button("Add person"))
  await expect.element(nameOf(0)).toHaveFocus()
  await expect.element(nameOf(0)).toHaveAttribute("name", "people.0.name")
})

it("takes out a row, and keeps the elements, the texts and the errors of the others", async () => {
  await team({ people: [...people("Ada", "Bob"), { name: "", phones: [{ number: 1 }] }], since: "2024-02-29" })
  const last = nameOf(2).element()
  await userEvent.fill(page.getByRole("textbox", { name: "Number" }), "1,50")
  await send()
  await expect.element(nameOf(2)).toHaveFocus()
  await userEvent.click(button("Remove Person 2"))
  await expect.element(group("Person 2")).toHaveFocus()
  expect(nameOf(1).element()).toBe(last)
  await expect.element(nameOf(1)).toHaveAttribute("name", "people.1.name")
  await expect.element(nameOf(1)).toHaveAccessibleDescription("Enter a value")
  await expect.element(page.getByRole("textbox", { name: "Number" })).toHaveValue("1,50")
  await userEvent.click(button("Remove Person 2"))
  await expect.element(group("Person 1")).toHaveFocus()
  await userEvent.click(button("Remove Person 1"))
  await expect.element(button("Add person")).toHaveFocus()
})

it("moves what a save refused along with its row, and drops it with its row", async () => {
  await team({ people: people("Ada", "Taken", "Cy"), since: "2024-02-29" })
  await send()
  await expect.element(nameOf(1)).toHaveAccessibleDescription("This name is taken")
  await userEvent.click(button("Remove Person 1"))
  await expect.element(nameOf(0)).not.toHaveAccessibleDescription("This name is taken")
})

it("says what a list lacks at its button, and leads there when no control is wrong", async () => {
  await team({ people: people("Ada"), since: "2024-02-29" })
  await send()
  await expect.element(button("Add person")).toHaveFocus()
  await expect.element(button("Add person")).toHaveAccessibleDescription("Add 1 more. You need at least 2")
  await userEvent.click(button("Add person"))
  await expect.element(button("Add person")).not.toHaveAttribute("data-invalid")
})

it("keeps half a date, leads to the part to fix, and saves the day people typed", async () => {
  await team({ people: people("Ada", "Bob") })
  await userEvent.fill(field("Day"), "05")
  await userEvent.fill(field("Month"), "13")
  await userEvent.fill(field("Year"), "2024")
  await send()
  await expect.element(field("Month")).toHaveFocus()
  await expect.element(field("Month")).toHaveAccessibleDescription("Enter the month as a number from 1 to 12")
  await userEvent.fill(field("Month"), "2")
  await expect.element(field("Day")).toHaveValue("05")
  await userEvent.fill(field("Year"), "2019")
  await send()
  await expect.element(field("Day")).toHaveAccessibleDescription("Enter 1 January 2020 or later")
  await userEvent.fill(field("Year"), "2024")
  await send()
  await expect.element(page.getByRole("status", { name: "Saved" })).toHaveTextContent("Ada,Bob 2024-02-05T00:00:00.000Z")
})

it("saves on a click, also when leaving the last field draws an error above the button", async () => {
  await team({ people: people("", "Bob") })
  await userEvent.fill(field("Day"), "5")
  // As long as a person holds the button down.
  await userEvent.click(button("Send"), { delay: 100 })
  await expect.element(nameOf(0)).toHaveFocus()
  await expect.element(nameOf(0)).toHaveAccessibleDescription("Enter a value")
})

it("leads to what a save refuses after a click, with the focus still in a field", async () => {
  await team({ people: people("Ada", "Taken"), since: "2024-02-29" })
  await userEvent.fill(field("Year"), "2025")
  await userEvent.fill(field("Day"), "28")
  await userEvent.click(button("Send"), { delay: 100 })
  await expect.element(nameOf(1)).toHaveFocus()
})
