import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Note = Schema.Struct({ title: Schema.NonEmptyString, body: Schema.NonEmptyString })
  const NoteForm = OmegaForm.init().make("NoteForm", Note)

  const sent: Array<unknown> = []
  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($, value) => {
      sent.push(value)
      return $.model
    },
    view: (h) =>
      NoteForm.Form(h, {
        onEmit: { Submitted: ({ value }) => value },
        view: ({ root, submit }) =>
          root(h.form).children(
            NoteForm.Input(h, "title"),
            NoteForm.Input(h, "body", { kind: "textarea" }),
            submit(h.button).children("Save")
          )
      })
  })

  let close = () => Promise.resolve()
  afterEach(() => close())

  it("Enter inserts a newline in a textarea", async () => {
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    close = async () => {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      container.remove()
    }
    await Effect.runPromise(BrowserHost.mountEffect(Page, {}, container).pipe(Scope.provide(scope)))
    const title = page.getByRole("textbox", { name: "Title" })
    const body = page.getByRole("textbox", { name: "Body" })
    await title.fill("t")
    await body.click()
    await userEvent.keyboard("a{Enter}b")
    await expect.element(body).toHaveValue("a\nb")
    expect(sent).toEqual([])
    await title.click()
    await userEvent.keyboard("{Enter}")
    await expect.poll(() => sent).toEqual([{ title: "t", body: "a\nb" }])
  })
}
