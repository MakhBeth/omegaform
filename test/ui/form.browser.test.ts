import { Deferred, Effect, Exit, Schema, Scope } from "effect"
import { Command, UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { type Locator, page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.init()
const Text = Schema.String.check(Schema.isMinLength(2))
const Trio = Schema.Struct({ a: Text, b: Text, c: Text })

let calls = 0
let answer = Deferred.makeUnsafe<void, OmegaForm.Rejected>()
const refuse = (path: string) => {
  const pending = answer
  answer = Deferred.makeUnsafe()
  Effect.runSync(Deferred.fail(pending, new OmegaForm.Rejected({ errors: [{ path, message: "taken" }] })))
}

class SaveTrio extends Command.Service<SaveTrio>()("SaveTrio", {
  args: { trio: Schema.toType(Trio) },
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(() =>
    Effect.suspend(() => {
      calls++
      return Deferred.await(answer)
    })
  )
}

const Plain = form.make("PlainForm", Trio)
const Saving = form.make("SavingForm", Trio, { save: (trio) => SaveTrio.make({ trio }) })
const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String } })
const base = { name: "Page", model: Schema.String, message: Message } as const

const PlainPage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h, sent) =>
    Plain.Form(h, {
      props: { initial: { a: "ok" } },
      onEmit: { Submitted: ({ value }) => Message.Sent({ text: `${value.a} ${value.b} ${value.c}` }) },
      view: ({ field, root, submit }) =>
        root(h.form).children(
          (["a", "b", "c"] as const).map((name) => {
            const own = field(name)
            return h.div.key(name).children(
              own.input(h.input.attr("aria-label", name)),
              h.p.attr("id", own.errorId).children(own.errors.join(" "))
            )
          }),
          submit(h.button).children("Save"),
          h.output(sent)
        )
    })
})

const SavingPage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h) =>
    h.div(
      h.input.attr("aria-label", "outside"),
      Saving.Form(h, {
        props: { initial: { a: "ok", b: "ok", c: "ok" } },
        onEmit: { Submitted: () => Message.Sent({ text: "saved" }) },
        view: ({ field, reset, root, submit }) =>
          root(h.form).children(
            field("a").input(h.input.attr("aria-label", "a")),
            field("b").input(h.input.attr("aria-label", "b")),
            submit(h.button).children("Save"),
            reset(h.button).children("Reset")
          )
      })
    )
})

const PlainOutsidePage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h, sent) =>
    h.div(
      h.button.attrs({ type: "submit", form: "plain" }).children("Save"),
      Plain.Form(h, {
        props: { initial: { a: "ok", b: "ok" } },
        onEmit: { Submitted: ({ value }) => Message.Sent({ text: `${value.a} ${value.b} ${value.c}` }) },
        view: ({ field, root }) =>
          root(h.form.attr("id", "plain")).children(
            field("a").input(h.input.attr("aria-label", "a")),
            field("c").input(h.input.attr("aria-label", "c")),
            h.output(sent)
          )
      })
    )
})

const SavingOutsidePage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h) =>
    Saving.Form(h, {
      props: { initial: { a: "ok", b: "ok", c: "ok" } },
      onEmit: { Submitted: () => Message.Sent({ text: "saved" }) },
      view: ({ field, root, submit }) =>
        h.div(
          submit(h.button.attr("form", "saving")).children("Save"),
          root(h.form.attr("id", "saving")).children(
            field("a").input(h.input.attr("aria-label", "a")),
            field("b").input(h.input.attr("aria-label", "b"))
          )
        )
    })
})

let close = () => Promise.resolve()
afterEach(() => close())

const open = async (
  mount: (container: HTMLElement) => Effect.Effect<unknown, unknown, SaveTrio | Scope.Scope>,
  parent: HTMLElement | ShadowRoot = document.body
) => {
  const container = document.createElement("div")
  parent.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  await Effect.runPromise(
    mount(container).pipe(Effect.provide(SaveTrio.layer), Scope.provide(scope))
  )
}

const textbox = (name: string) => page.getByRole("textbox", { name, exact: true })
const [a, b, c, outside] = [textbox("a"), textbox("b"), textbox("c"), textbox("outside")] as const
const save = page.getByRole("button", { name: "Save" })
const settled = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50)))

it("submits on Enter, and takes people to the first error", async () => {
  await open((container) => BrowserHost.mountEffect(PlainPage, {}, container))
  await a.click()
  await userEvent.keyboard("{Enter}")
  await expect.element(b).toHaveFocus()
  await expect.element(b).toHaveAccessibleDescription(/at least 2 characters/)
  await userEvent.keyboard("yes")
  await c.fill("no")
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByRole("status")).toHaveTextContent("ok yes no")
})

it("leaves the field for the button at a click, also when nothing is saved", async () => {
  await open((container) => BrowserHost.mountEffect(PlainPage, {}, container))
  for (const field of [a, b, c]) await field.fill("ok")
  await save.click()
  await expect.element(save).toHaveFocus()
})

it("draws a control below its label, also without the style sheet", async () => {
  const Page = Html.component(base).make({
    init: () => "",
    update: (_, { text }) => text,
    view: (h) => Plain.Form(h, { view: ({ root }) => root(h.form).children(Plain.Input(h, "a", { tip: "A tip" })) })
  })
  await open((container) => BrowserHost.mountEffect(Page, {}, container))
  const box = (locator: Locator) => locator.element().getBoundingClientRect()
  const control = box(page.getByRole("textbox", { name: "A" }))
  expect(control.top).toBeGreaterThanOrEqual(box(page.getByText("A", { exact: true })).bottom)
  expect(box(page.getByText("A tip")).top).toBeGreaterThanOrEqual(control.bottom)
})

it("keeps the focus while it saves, and takes people to what was refused", async () => {
  calls = 0
  await open((container) => BrowserHost.mountEffect(SavingPage, {}, container))
  await a.click()
  await userEvent.keyboard("{Enter}")
  await expect.element(a).toBeDisabled()
  await expect.element(save).toHaveFocus()
  await expect.element(save).toHaveAttribute("aria-disabled", "true")
  await expect.element(save).not.toHaveAttribute("disabled")
  await userEvent.keyboard("{Enter}")
  await userEvent.keyboard(" ")
  expect(calls).toBe(1)

  refuse("b")
  await expect.element(b).toHaveFocus()
  await expect.element(b).toBeEnabled()

  await userEvent.keyboard("{Enter}")
  await expect.element(save).toHaveFocus()
  refuse("")
  await settled()
  await expect.element(save).toHaveFocus()
})

it("submits from a button outside the form, and on Enter", async () => {
  await open((container) => BrowserHost.mountEffect(PlainOutsidePage, {}, container))
  await save.click()
  await expect.element(c).toHaveFocus()
  await userEvent.keyboard("yes")
  await save.click()
  await expect.element(page.getByRole("status")).toHaveTextContent("ok ok yes")
  await c.fill("new")
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByRole("status")).toHaveTextContent("ok ok new")
})

it("keeps the focus on a submit part outside the form while it saves", async () => {
  await open((container) => BrowserHost.mountEffect(SavingOutsidePage, {}, container))
  await a.click()
  await userEvent.keyboard("{Enter}")
  await expect.element(a).toBeDisabled()
  await expect.element(save).toHaveFocus()
  await expect.element(save).toHaveAttribute("aria-disabled", "true")
  refuse("b")
  await expect.element(b).toHaveFocus()
})

it("takes people to what is refused at once", async () => {
  Effect.runSync(Deferred.fail(answer, new OmegaForm.Rejected({ errors: [{ path: "b", message: "taken" }] })))
  await open((container) => BrowserHost.mountEffect(SavingPage, {}, container))
  await a.click()
  await userEvent.keyboard("{Enter}")
  await expect.element(b).toHaveFocus()
  answer = Deferred.makeUnsafe()
})

it("moves the focus in a shadow root too", async () => {
  const host = document.createElement("div")
  document.body.append(host)
  await open((container) => BrowserHost.mountEffect(SavingPage, {}, container), host.attachShadow({ mode: "open" }))
  await a.click()
  await userEvent.keyboard("{Enter}")
  await expect.element(a).toBeDisabled()
  await expect.poll(() => host.shadowRoot?.activeElement?.textContent).toBe("Save")
  refuse("b")
  await expect.poll(() => host.shadowRoot?.activeElement?.getAttribute("aria-label")).toBe("b")
})

it.each([["outside", outside], ["Reset", page.getByRole("button", { name: "Reset" })]] as const)(
  "leaves the focus alone when people moved on while it saved: %s",
  async (_, elsewhere) => {
    await open((container) => BrowserHost.mountEffect(SavingPage, {}, container))
    await save.click()
    await userEvent.tab()
    if (_ === "outside") await outside.click()
    await expect.element(elsewhere).toHaveFocus()
    refuse("b")
    await expect.element(b).toHaveAttribute("aria-invalid", "true")
    await settled()
    await expect.element(elsewhere).toHaveFocus()
  }
)

const SummaryPage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h) =>
    Plain.Form(h, {
      onEmit: { Submitted: () => Message.Sent({ text: "sent" }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          Plain.Input(h, "a"),
          Plain.Input(h, "b"),
          Plain.Errors(h),
          submit(h.button).children("Save")
        )
    })
})

const summary = page.getByRole("alert")

it("takes people to the summary, and from an entry to its field", async () => {
  await open((container) => BrowserHost.mountEffect(SummaryPage, {}, container))
  await textbox("A").click()
  await userEvent.keyboard("{Enter}")
  await expect.element(summary).toHaveFocus()
  await expect.element(summary).toMatchTextContent(/^The form includes errors/)
  await page.getByRole("link", { name: "B", exact: true }).click()
  await expect.element(textbox("B")).toHaveFocus()
  await expect.element(textbox("B")).toHaveAccessibleDescription(/at least 2 characters/)
})

const SavingSummaryPage = Html.component(base).make({
  init: () => "",
  update: (_, { text }) => text,
  view: (h) =>
    Saving.Form(h, {
      props: { initial: { a: "ok", b: "ok", c: "ok" } },
      onEmit: { Submitted: () => Message.Sent({ text: "saved" }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          Saving.Input(h, "a"),
          Saving.Errors(h),
          submit(h.button).children("Save")
        )
    })
})

it.each([["a field", "b"], ["the whole form", ""]] as const)(
  "takes people to the summary when the server refuses %s",
  async (_, path) => {
    await open((container) => BrowserHost.mountEffect(SavingSummaryPage, {}, container))
    await textbox("A").click()
    await userEvent.keyboard("{Enter}")
    await expect.element(save).toHaveFocus()
    refuse(path)
    await expect.element(summary).toHaveFocus()
    await expect.element(summary).toMatchTextContent(/taken/)
  }
)
