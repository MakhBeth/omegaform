import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { OmegaForm } from "../../src/index.ts"
import { mountForm, type View } from "./css.ts"

const Color = Schema.Literals(["red", "green"])
const { Form, Input } = OmegaForm.init({
  classes: {
    input: "c-input",
    clearable: "c-clearable",
    clear: "c-clear",
    arrow: "c-arrow",
    chips: "c-chips",
    "chips-input": "c-chips-input",
    chip: "c-chip",
    "chip-remove": "c-chip-remove",
    positioner: "c-positioner",
    popup: "c-popup",
    option: "c-option",
    "option-check": "c-option-check",
    empty: "c-empty"
  }
}).make("ColorsForm", Schema.Struct({ color: Color, colors: Schema.Array(Color) }))

type H = Parameters<View>[0]
type Drawn = ReturnType<typeof Input<unknown, "color">>

let close = () => Promise.resolve()
afterEach(() => close())

const mount = async (draw: (h: H) => Drawn) => {
  const mounted = await mountForm((h) =>
    Form(h, {
      props: { initial: { color: "red", colors: ["red"] } },
      view: ({ root }) => root(h.form).children(draw(h))
    })
  )
  close = mounted.close
  return () => [...new Set([...mounted.element.querySelectorAll("[class]")].map((element) => element.className))].sort()
}

const list = ["c-option", "c-option-check", "c-popup", "c-positioner"]
const chips = ["c-chip", "c-chip-remove", "c-chips"]

it("reach a list that opens", async () => {
  const classes = await mount((h) => Input(h, "colors", { kind: "multiple" }))
  await userEvent.click(page.getByRole("combobox"))
  await expect.poll(classes).toEqual(["c-arrow", "c-input", ...list])
})

it("reach an autocomplete, also with nothing to choose", async () => {
  const classes = await mount((h) => Input(h, "color", { kind: "autocomplete" }))
  await userEvent.click(page.getByRole("combobox"))
  await expect.poll(classes).toEqual(["c-clear", "c-clearable", "c-empty", "c-input", ...list])
  await userEvent.fill(page.getByRole("combobox"), "zzz")
  await expect.poll(() => document.querySelector(".c-empty")?.textContent).toBe("No option matches")
})

it("reach the chips, whose input is not an `input`", async () => {
  const classes = await mount((h) => Input(h, "colors", { kind: "autocompletemultiple" }))
  await userEvent.click(page.getByRole("combobox"))
  await expect.poll(classes).toEqual([...chips, "c-chips-input", "c-empty", ...list].sort())
})

it("replaced by the class of one field, on its main element only", async () => {
  const attrs = { class: "mine" }
  const classes = await mount((h) => Input(h, "colors", { kind: "autocompletemultiple", attrs }))
  await userEvent.click(page.getByRole("combobox"))
  await expect.poll(classes).toEqual([...chips, "c-empty", ...list, "mine"].sort())
})
