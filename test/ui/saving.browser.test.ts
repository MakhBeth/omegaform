import { Deferred, Effect, Exit, Schema, Scope } from "effect"
import { Command } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"

const Note = Schema.Struct({ title: Schema.NonEmptyString, text: Schema.String })
type Note = typeof Note.Type

let answer = Deferred.makeUnsafe<Note, OmegaForm.Rejected>()

class SaveNote extends Command.Service<SaveNote>()("SaveNote", { success: Note, error: OmegaForm.Rejected }) {
  static readonly layer = this.toLayer(() => Effect.suspend(() => Deferred.await(answer)))
}

/** People can go on writing in it while the form saves. */
const open = OmegaForm.renderer<string>((h, f) =>
  f.wrap(h.input.attrs({ id: f.id, name: f.path }).value(f.value ?? "").on("input", ({ value }) => f.change(value)))
)

const NoteForm = OmegaForm.init({ inputs: { open } }).make("NoteForm", Note, {
  save: () => SaveNote.make(),
  followInitial: (note) => note,
  answerWins: true
})

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NoteForm.Form(h, {
      props: { initial: { title: "one", text: "first" } },
      view: ({ root, submit }) =>
        root(h.form).children(
          NoteForm.Input(h, "title"),
          NoteForm.Input(h, "text", { kind: "open" }),
          submit(h.button).children("Save")
        )
    })
})

let close = () => Promise.resolve()
afterEach(() => close())

const mount = async () => {
  answer = Deferred.makeUnsafe()
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  const mounted = BrowserHost.mountEffect(Page, {}, container)
  await Effect.runPromise(Scope.provide(Effect.provide(mounted, SaveNote.layer), scope))
}

const title = page.getByRole("textbox", { name: "Title" })
const text = page.getByRole("textbox", { name: "Text (optional)" })
const save = page.getByRole("button", { name: "Save" })

it("an answer that wins leaves the focus where people were writing", async () => {
  await mount()
  await save.click()
  await expect.element(title).toBeDisabled()
  await text.fill("second")
  const written = text.element()
  Effect.runSync(Deferred.succeed(answer, { title: "ONE", text: "FIRST" }))
  await expect.element(title).toHaveValue("ONE")
  await expect.element(text).toHaveValue("FIRST")
  await expect.element(text).toHaveFocus()
  expect(text.element()).toBe(written)
  await userEvent.keyboard("!")
  await expect.element(text).toHaveValue("FIRST!")
})

it("a lock leaves the focus on the button, and then people can go on", async () => {
  await mount()
  const gate = Deferred.makeUnsafe<void>()
  await title.fill("mine")
  await userEvent.keyboard("{Enter}")
  await expect.element(title).toBeDisabled()
  Effect.runSync(Deferred.fail(
    answer,
    new OmegaForm.Rejected({ errors: [{ path: "title", message: "Taken" }], lockedUntil: Deferred.await(gate) })
  ))
  await expect.element(page.getByText("Taken")).toBeVisible()
  await expect.element(title).toBeDisabled()
  await expect.element(save).toHaveFocus()
  await expect.element(save).toHaveAttribute("aria-disabled", "true")
  Effect.runSync(Deferred.succeed(gate, undefined))
  await expect.element(title).toBeEnabled()
  await expect.element(save).toHaveFocus()
  await expect.element(save).not.toHaveAttribute("aria-disabled")
  await expect.element(title).toHaveValue("mine")
})
