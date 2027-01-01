import { Effect, Exit, Redacted, Schema, Scope } from "effect"
import { Command, UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import * as Field from "../../src/form/field.ts"
import * as Form from "../../src/form/form.ts"
import * as Input from "../../src/form/input.ts"
import * as Messages from "../../src/form/messages.ts"
import { email, search, tel, textarea, url } from "../../src/form/texts.ts"
import { OmegaForm } from "../../src/index.ts"

const Texts = Schema.Struct({
  text: Schema.NonEmptyString,
  email: Schema.NonEmptyString,
  tel: Schema.NonEmptyString,
  url: Schema.NonEmptyString,
  search: Schema.NonEmptyString,
  textarea: Schema.NonEmptyString,
  password: Schema.Redacted(Schema.NonEmptyString),
  count: Schema.Finite,
  born: Schema.DateFromString,
  at: Schema.String
})

const filled = {
  text: "Ada",
  email: "a@b.c",
  tel: "012",
  url: "https://a.b",
  search: "all",
  textarea: "one\ntwo",
  password: "secret-1",
  count: "1,50",
  "born.day": "5",
  "born.month": "2",
  "born.year": "2024",
  at: "9:30"
}

const Message = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
const shell = Html.component({ name: "Page", model: Schema.String, message: Message })

/** What a form sent, with its secret opened. */
const told = (value: unknown) => {
  const { password, ...others } = Schema.decodeUnknownSync(Schema.toType(Texts))(value)
  return JSON.stringify({ ...others, password: Redacted.value(password) })
}

const AllForm = OmegaForm.init().make("AllForm", Texts)
const AllPage = shell.make({
  init: () => "",
  update: (_, { value }) => told(value),
  view: (h, sent) =>
    AllForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ value }) },
      view: ({ isDirty, root, submit }) =>
        root(h.form).children(
          AllForm.Input(h, "text"),
          AllForm.Input(h, "email", { kind: "email" }),
          AllForm.Input(h, "tel", { kind: "tel" }),
          AllForm.Input(h, "url", { kind: "url" }),
          AllForm.Input(h, "search", { kind: "search" }),
          AllForm.Input(h, "textarea", { kind: "textarea" }),
          AllForm.Input(h, "password", { kind: "password" }),
          AllForm.Input(h, "count"),
          AllForm.Input(h, "born"),
          AllForm.Input(h, "at", { kind: "time" }),
          submit(h.button).children("Send"),
          h.output.attr("data-dirty", String(isDirty)).children(sent)
        )
    })
})

const Small = Schema.Struct({
  field: Schema.NonEmptyString,
  text: Schema.NonEmptyString,
  email: Schema.NonEmptyString,
  tel: Schema.NonEmptyString,
  url: Schema.NonEmptyString,
  search: Schema.NonEmptyString,
  textarea: Schema.NonEmptyString
})
const SmallForm = Messages.withMessages(Form.make("SmallForm", Small), Messages.english)
const SmallPage = shell.make({
  init: () => "",
  update: (_, { value }) => JSON.stringify(value),
  view: (h, sent) =>
    SmallForm(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ value }) },
      view: (form) =>
        form.root(h.form).children(
          Field.make(form, "field").input(h.input),
          Input.text(form, "text"),
          email(form, "email"),
          tel(form, "tel"),
          url(form, "url"),
          search(form, "search"),
          textarea(form, "textarea"),
          form.submit(h.button).children("Send"),
          h.output.children(sent)
        )
    })
})

const Name = Schema.Struct({ name: Schema.NonEmptyString })
const saves: Array<string> = []
let answer: Effect.Effect<void, OmegaForm.Rejected> = Effect.void
class SaveName extends Command.Service<SaveName>()("SaveName", {
  args: { name: Schema.String },
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(({ name }) =>
    Effect.suspend(() => {
      saves.push(name)
      return answer
    })
  )
}
const SavedForm = OmegaForm.init().make("SavedForm", Name, {
  save: ({ name }) => SaveName.make({ name })
})
const SavedPage = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    SavedForm.Form(h, {
      props: { initial: { name: "Ada" } },
      view: ({ isDirty, root, submit }) =>
        root(h.form).children(
          SavedForm.Input(h, "name"),
          submit(h.button).children("Send"),
          h.output(String(isDirty))
        )
    })
})

let close = () => Promise.resolve()
afterEach(async () => {
  await close()
  saves.length = 0
  answer = Effect.void
})

const placed = (html = "") => {
  const container = document.body.appendChild(document.createElement("div"))
  container.innerHTML = html
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  return { container, scope }
}

const mount = async (mounted: (container: Element) => Effect.Effect<unknown, never, Scope.Scope>) => {
  const { container, scope } = placed()
  await Effect.runPromise(mounted(container).pipe(Scope.provide(scope)))
  await expect.element(page.getByRole("button", { name: "Send" })).toBeVisible()
}

/** As a program does that fills a page, without the events of a person. */
const put = (name: string, value: string): HTMLElement => {
  // SAFETY: the name is of a text control.
  const control = document.querySelector(`[name="${name}"]`) as HTMLInputElement
  control.value = value
  return control
}

const fill = (name: string, value: string) => put(name, value).dispatchEvent(new Event("change", { bubbles: true }))

const send = () => userEvent.click(page.getByRole("button", { name: "Send" }))
const output = () => document.querySelector("output")?.textContent
const all = JSON.stringify({
  text: "Ada",
  email: "a@b.c",
  tel: "012",
  url: "https://a.b",
  search: "all",
  textarea: "one\ntwo",
  count: 1.5,
  born: "2024-02-05T00:00:00.000Z",
  at: "09:30",
  password: "secret-1"
})

it("takes what a program fills in with only a `change`", async () => {
  await mount((container) => BrowserHost.mountEffect(AllPage, {}, container))
  for (const [name, value] of Object.entries(filled)) fill(name, value)
  await send()
  await expect.poll(output).toBe(all)
})

it("takes it in the small inputs and in a field drawn by the page", async () => {
  await mount((container) => BrowserHost.mountEffect(SmallPage, {}, container))
  const names = ["field", "text", "email", "tel", "url", "search", "textarea"]
  for (const name of names) fill(name, `a-${name}`)
  await send()
  await expect.poll(output).toBe(JSON.stringify(Object.fromEntries(names.map((name) => [name, `a-${name}`]))))
})

it("has what the browser filled in without any event before the code ran", async () => {
  const { html, state } = await Effect.runPromise(HtmlServer.renderToHtml(AllPage, {}))
  // SAFETY: it is the state, as a page carries it.
  const sent = JSON.parse(HtmlServer.serializeState(state)) as typeof state
  const { container, scope } = placed(html)
  for (const [name, value] of Object.entries(filled)) put(name, value)
  const root = await Effect.runPromise(
    HtmlHydrate.hydrateEffect(AllPage, {}, container, sent).pipe(Scope.provide(scope))
  )
  await Effect.runPromise(root.adopted)
  await send()
  await expect.poll(output).toBe(all)
})

it("is no edit when people leave a field: what the server refused stays, and so does a form without changes", async () => {
  await mount((container) => BrowserHost.mountEffect(SavedPage, {}, container).pipe(Effect.provide(SaveName.layer)))
  const name = page.getByRole("textbox", { name: "Name" })
  const changes: Array<string> = []
  name.element().addEventListener("change", () => changes.push("change"))
  answer = Effect.fail(new OmegaForm.Rejected({ errors: [{ path: "name", message: "Taken" }] }))
  await userEvent.fill(name, "Eve")
  // The browser says it when Enter sends the form, and again when people leave the field.
  await userEvent.keyboard("{Enter}")
  await expect.element(name).toHaveAccessibleDescription("Taken")
  expect(changes).toEqual(["change"])
  fill("name", "Eve")
  await new Promise((resolve) => setTimeout(resolve, 50))
  await expect.element(name).toHaveAccessibleDescription("Taken")
  fill("name", "Ada")
  await expect.element(name).not.toHaveAccessibleDescription("Taken")
  await expect.poll(output).toBe("false")
  fill("name", "Ada")
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(output()).toBe("false")
  expect(saves).toEqual(["Eve"])
})

it("keeps half a number as it is when people leave it", async () => {
  await mount((container) => BrowserHost.mountEffect(AllPage, {}, container))
  const count = page.getByRole("textbox", { name: "Count" })
  await userEvent.fill(count, "1,")
  await send()
  await expect.element(count).toHaveAccessibleDescription("Enter a number")
  count.element().dispatchEvent(new Event("change", { bubbles: true }))
  await expect.element(count).toHaveValue("1,")
  await expect.element(count).toHaveAccessibleDescription("Enter a number")
})
