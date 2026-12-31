import { Effect, Exit, Schema, Scope } from "effect"
import { Command } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import * as Feedback from "../../src/Feedback.ts"
import * as Form from "../../src/Form.ts"
import { OmegaForm } from "../../src/index.ts"
import * as Input from "../../src/Input.ts"
import { make } from "../modules/forms.ts"

const Note = Schema.Struct({ note: Schema.NonEmptyString.check(Schema.isMinLength(3)) })
class Save extends Command.Service<Save>()("Save", { error: OmegaForm.Rejected }) {
  static readonly layer = this.toLayer(() => Effect.void)
}
const save = { save: () => Save.make() }

const Told = OmegaForm.make("Told", Note, save)
const Small = make("Small", Note).pipe(Form.withSave(() => Save.make()))

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ form: Schema.String }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    return h.props.form === "OmegaForm"
      ? Told.Form(h, {
          view: ({ root, submit }) =>
            root(h.form).children(Told.Errors(h), Told.Input(h, "note"), submit(h.button).children("Save"))
        })
      : Small(h, {
          view: (form) =>
            form.root(h.form).children(Feedback.errors(form), Input.text(form, "note"), form.submit(h.button).children("Save"))
        })
  }
})

let close = () => Promise.resolve()
afterEach(() => close())

const mount = async (form: string) => {
  const container = document.createElement("div")
  document.body.append(container)
  const scope = Scope.makeUnsafe()
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }
  const mounted = BrowserHost.mountEffect(Page, { form }, container)
  await Effect.runPromise(Scope.provide(Effect.provide(mounted, Save.layer), scope))
}

for (const form of ["OmegaForm", "the modules"]) {
  for (const [by, ring] of [["mouse", false], ["keyboard", true]] as const) {
    it(`${form}: a submit with the ${by} lands on the summary ${ring ? "with" : "without"} a ring`, async () => {
      await mount(form)
      await page.getByRole("textbox").fill("ab")
      await (by === "mouse" ? page.getByRole("button", { name: "Save" }).click() : userEvent.keyboard("{Enter}"))
      await expect.poll(() => document.activeElement?.matches("[data-omega-form=summary]")).toBe(true)
      expect(document.activeElement?.matches(":focus-visible")).toBe(ring)
    })
  }
}
