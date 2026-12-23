import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import css from "../../src/ui/omega.css?inline"
import { OmegaForm } from "../../src/index.ts"
import { contrast, mountForm, useStyles } from "./css.ts"

const word = "a".repeat(60)
const max = (length: number) => Schema.String.check(Schema.isMaxLength(length))
const Color = Schema.Literals(["red", "green"])

const { Errors, Form, Input, Status } = OmegaForm.init().make("LookForm", Schema.Struct({
  text: Schema.NonEmptyString,
  long: Schema.String.check(Schema.makeFilter(() => word)),
  free: Schema.String,
  short: max(5),
  wide: max(255),
  color: Color
}))

type Draw = (h: Html.H<unknown>) => ReturnType<typeof Input<unknown, "text">>

const cleanups: Array<() => unknown> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

const styles = (options?: Parameters<typeof useStyles>[0]) => {
  cleanups.push(useStyles(options))
}

const mount = async (draws: ReadonlyArray<Draw>, style?: string) => {
  const mounted = await mountForm(
    (h) =>
      Form(h, {
        props: { initial: { long: "x" } },
        view: ({ root, submit }) =>
          root(h.form).children(
            ...draws.map((draw) => draw(h)),
            Errors(h),
            Status(h),
            submit(h.button).children("Save")
          )
      }),
    style === undefined ? {} : { style }
  )
  cleanups.push(mounted.close)
  return mounted.element
}

const rootSize = (size: string) => {
  document.documentElement.style.fontSize = size
  cleanups.push(() => document.documentElement.style.removeProperty("font-size"))
}

const find = (container: Element, selector: string): HTMLElement =>
  container.querySelector<HTMLElement>(selector) ?? expect.unreachable(`no ${selector}`)
const mark = (container: Element, value: string) => find(container, `[data-omega="${value}"]`)
const height = (element: Element) => element.getBoundingClientRect().height
const width = (element: Element) => element.getBoundingClientRect().width
const save = page.getByRole("button", { name: "Save" })
const text: Draw = (h) => Input(h, "text")

it("an app wins", async () => {
  styles({
    before: "input { color: rgb(1, 2, 3) } @layer reset { input { font: 10px serif } }",
    after: "@layer omega-form { input { background-color: rgb(4, 5, 6) } }"
  })
  const style = getComputedStyle(mark(await mount([text]), "input"))
  expect(style.color).toBe("rgb(1, 2, 3)")
  expect(style.fontSize).toBe("16px")
  expect(style.backgroundColor).toBe("rgb(4, 5, 6)")
})

it("fields are at least 16px", async () => {
  styles()
  for (const [parent, size] of [["14px", "16px"], ["20px", "20px"]]) {
    const form = await mount([text], `font-size: ${parent}`)
    expect(getComputedStyle(mark(form, "input")).fontSize).toBe(size)
  }
})

it("controls are at least 44px", async () => {
  styles()
  const form = await mount([text, (h) => Input(h, "color", { kind: "select" })])
  for (const size of ["16px", "14px"]) {
    rootSize(size)
    for (const control of ["input", "select", "button"]) {
      expect(height(find(form, control)), `${control} at ${size}`).toBeGreaterThanOrEqual(44)
    }
  }
})

it("nothing leaves a narrow page", async () => {
  styles()
  rootSize("32px")
  const form = await mount([(h) => Input(h, "long", { label: word, hint: word, tip: word })], "width: 320px")
  await save.click()
  await expect.poll(() => page.getByRole("alert").element().textContent, { timeout: 1000 }).toContain(word)
  expect(mark(form, "error").textContent).toBe(word)
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth)
})

it("widths", async () => {
  styles()
  const draws: ReadonlyArray<Draw> = [(h) => Input(h, "short"), (h) => Input(h, "wide"), (h) => Input(h, "free")]
  const widths = async (container: string) =>
    [...(await mount(draws, `width: ${container}`)).querySelectorAll("input")].map(width)
  const [short = 0, wide, free] = await widths("1000px")
  expect(free).toBe(384)
  expect(wide).toBe(free)
  expect(short).toBeLessThan(384 / 2)
  expect((await widths("200px"))[2]).toBe(200)
})

it("without the stylesheet, a long maximum stays on the page", async () => {
  const form = await mount([(h) => Input(h, "wide")], "width: 320px")
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth)
})

it("states", async () => {
  styles({ after: ":root { --omega-danger: rgb(9, 0, 0); --omega-border: rgb(0, 9, 0); --omega-border-hover: rgb(0, 0, 9) }" })
  const form = await mount([text, (h) => Input(h, "free", { attrs: { disabled: "" } })])
  const input = find(form, "[name=text]")
  const disabled = find(form, "[name=free]")
  const border = (element: Element) => expect.poll(() => getComputedStyle(element).borderBlockStartColor)
  await border(input).toBe("rgb(0, 9, 0)")
  await userEvent.hover(input)
  await border(input).toBe("rgb(0, 0, 9)")
  await userEvent.hover(disabled, { force: true })
  expect(disabled.matches(":hover")).toBe(true)
  await border(disabled).toBe("rgb(0, 9, 0)")
  await save.click()
  await border(input).toBe("rgb(9, 0, 0)")
  await userEvent.hover(input)
  await border(input).toBe("rgb(9, 0, 0)")
  await userEvent.click(input)
  expect(getComputedStyle(input).outlineWidth).toBe("3px")
  expect(getComputedStyle(input).outlineStyle).toBe("solid")
  await border(input).toBe("rgb(9, 0, 0)")
})

for (const scheme of ["light", "dark"]) {
  it(`contrast in ${scheme}`, async () => {
    styles()
    const form = await mount(
      [
        (h) => Input(h, "text", { tip: "Advice" }),
        (h) => Input(h, "free", { attrs: { disabled: "" } })
      ],
      `color-scheme: ${scheme}; background: Canvas`
    )
    const look = (element: Element) => getComputedStyle(element)
    const on = look(form).backgroundColor
    const input = look(find(form, "[name=text]"))
    const muted = look(find(form, "[name=free]"))
    const submit = look(mark(form, "submit"))
    expect(contrast(input.color, input.backgroundColor)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(muted.color, muted.backgroundColor)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(look(mark(form, "tip")).color, on)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(submit.color, submit.backgroundColor)).toBeGreaterThanOrEqual(4.5)
    for (const beside of [on, input.backgroundColor]) {
      expect(contrast(input.borderBlockStartColor, beside)).toBeGreaterThanOrEqual(3)
    }
    await save.click()
    await expect.element(page.getByRole("alert")).not.toBeEmptyDOMElement()
    expect(contrast(look(mark(form, "error")).color, on)).toBeGreaterThanOrEqual(4.5)
    find(form, "[name=text]").focus()
    expect(input.outlineStyle).toBe("solid")
    expect(contrast(input.outlineColor, on)).toBeGreaterThanOrEqual(3)
  })
}

it("a control stays readable in a dark page that declares no color-scheme", async () => {
  styles()
  const input = getComputedStyle(mark(await mount([text], "background: black; color: white"), "input"))
  expect(contrast(input.color, input.backgroundColor)).toBeGreaterThanOrEqual(4.5)
})

it("stays light where Vite's build rewrites light-dark() and nobody declares color-scheme", async () => {
  const rewritten = css.replaceAll(
    /light-dark\((#\w+), (#\w+)\)/g,
    "var(--lightningcss-light, $1) var(--lightningcss-dark, $2)"
  )
  expect(rewritten).not.toContain("light-dark(#")
  const sheet = document.createElement("style")
  sheet.textContent = rewritten
  document.head.append(sheet)
  cleanups.push(() => sheet.remove())
  const submit = mark(await mount([text]), "submit")
  expect(getComputedStyle(submit).backgroundColor).toBe("rgb(59, 91, 219)")
})

it("empty parts take no space", async () => {
  styles()
  const form = await mount([text])
  for (const part of ["summary", "status"]) {
    const element = mark(form, part)
    const { marginBlockEnd, marginBlockStart } = getComputedStyle(element)
    expect([height(element), marginBlockStart, marginBlockEnd], part).toEqual([0, "0px", "0px"])
  }
})
