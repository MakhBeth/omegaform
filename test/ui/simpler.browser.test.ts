import { Effect, Exit, Schema, Scope } from "effect"
import { Component } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"
import type { MultipleControl } from "../../src/ui/inputs/multiple-control.ts"
import { checkboxesInput } from "../../src/ui/inputs/checkboxes.ts"
import { selectInput } from "../../src/ui/inputs/select.ts"
import { simplerWith } from "../../src/ui/inputs/simpler.ts"

const Letters = Schema.Literals(["x", "y", "z"])
const Picks = Schema.Struct({ one: Letters, many: Schema.Array(Letters) })

/** The same fallback as the built-in inputs, around code that `load` brings. */
const inputsWith = (load: () => Promise<typeof MultipleControl>) => {
  const Late = Component.lazy("Late", load)
  const props = { selected: [], options: [], labelId: "", attrs: {}, classes: {} }
  return {
    one: OmegaForm.renderer<OmegaForm.Choice>((h, f) => {
      const chosen = f.options.filter(({ value }) => value === f.value)
      return f.wrap(Late(h, { props, fallback: simplerWith(h, f, chosen, selectInput) }))
    }),
    many: OmegaForm.renderer<ReadonlyArray<OmegaForm.Choice>>((h, f) => {
      const held: ReadonlyArray<unknown> = f.value ?? []
      const chosen = f.options.filter(({ value }) => held.includes(value))
      return f.wrap(Late(h, { props, fallback: simplerWith(h, f, chosen, checkboxesInput) }))
    })
  }
}

const cleanups: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

const initial: typeof Picks.Encoded = { one: "y", many: ["x", "z"] }

const mount = async (load: () => Promise<typeof MultipleControl>) => {
  const sent: Array<unknown> = []
  const PicksForm = OmegaForm.init({ inputs: inputsWith(load) }).make("Picks", Picks)
  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
    init: () => null,
    update: ($, value) => {
      sent.push(value)
      return $.model
    },
    view: (h) =>
      PicksForm.Form(h, {
        props: { initial },
        onEmit: { Submitted: ({ value }) => value },
        view: ({ root, submit }) =>
          root(h.form).children(
            PicksForm.Input(h, "one", { kind: "one" }),
            PicksForm.Input(h, "many", { kind: "many" }),
            submit(h.button).children("Send")
          )
      })
  })
  const container = document.body.appendChild(document.createElement("div"))
  const scope = Scope.makeUnsafe()
  cleanups.push(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  })
  await Effect.runPromise(Effect.provideService(BrowserHost.mountEffect(Page, {}, container), Scope.Scope, scope))
  return { form: container.querySelector("form")!, sent, PicksForm }
}

it("while the code loads, shows the values in a locked select and still posts them", async () => {
  const { form, PicksForm } = await mount(() => new Promise(() => {}))
  for (const [name, text] of [["One", "y"], ["Many (optional)", "x, z"]] as const) {
    const select = page.getByRole("combobox", { name })
    await expect.element(select).toBeDisabled()
    await expect.element(select).toHaveAttribute("aria-busy", "true")
    expect(select.element().textContent).toBe(text)
  }
  const posted = OmegaForm.read(PicksForm, new FormData(form))
  expect(posted.ok && posted.value).toEqual(initial)
})

it("when the code doesn't arrive, people can still choose", async () => {
  const { form, PicksForm, sent } = await mount(() => Promise.reject(new Error("offline")))
  await page.getByRole("combobox", { name: "One" }).selectOptions("z")
  await page.getByRole("checkbox", { name: "y" }).click()
  const posted = OmegaForm.read(PicksForm, new FormData(form))
  expect(posted.ok && posted.value).toEqual({ one: "z", many: ["x", "y", "z"] })
  await page.getByRole("button", { name: "Send" }).click()
  await expect.poll(() => sent).toEqual([{ one: "z", many: ["x", "y", "z"] }])
})
