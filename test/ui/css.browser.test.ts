import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import css from "../../src/ui/omega-form.css?inline"
import { OmegaForm } from "../../src/index.ts"
import { contrast, mountForm, reducedMotion, SaveForever, useStyles } from "./css.ts"

const word = "a".repeat(60)
const max = (length: number) => Schema.String.check(Schema.isMaxLength(length))
const Color = Schema.Literals(["red", "green"])

const { Errors, Form, Input, Status } = OmegaForm.init().make("LookForm", Schema.Struct({
  text: Schema.NonEmptyString,
  long: Schema.String.check(Schema.makeFilter(() => word)),
  free: Schema.String,
  echo: Schema.String.check(Schema.makeFilter((typed) => `Not ${typed}`)),
  short: max(5),
  wide: max(255),
  color: Color,
  maybe: Schema.NullOr(Color),
  second: Schema.NullOr(Color),
  colors: Schema.Array(Color),
  terms: Schema.Boolean.check(Schema.makeFilter((ticked) => ticked || "Accept the terms")),
  asked: Schema.NonEmptyArray(Color),
  third: Schema.Finite,
  low: Schema.Finite.check(Schema.isGreaterThan(5)),
  count: Schema.Finite,
  born: Schema.String,
  at: Schema.String,
  city: Schema.String,
  cities: Schema.Array(Schema.String)
}))

type Draw = (h: Html.H<unknown>) => ReturnType<typeof Input<unknown, "text">>

const cleanups: Array<() => unknown> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

const styles = (options?: Parameters<typeof useStyles>[0]) => {
  cleanups.push(useStyles(options))
}

const initial = { long: "x", maybe: "red", second: "red", colors: ["red", "green"], low: 1, count: 1, third: 1 / 3, cities: ["long"], city: "long" } as const

const mount = async (draws: ReadonlyArray<Draw>, style?: string) => {
  const mounted = await mountForm(
    (h) =>
      Form(h, {
        props: { initial },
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
const mark = (container: Element, value: string) => find(container, `[data-omega-form="${value}"]`)
const height = (element: Element) => element.getBoundingClientRect().height
const width = (element: Element) => element.getBoundingClientRect().width
const save = page.getByRole("button", { name: "Save" })
const box = (element: Element) => element.getBoundingClientRect()
const look = (element: Element, pseudo?: string) => getComputedStyle(element, pseudo)
const expectRing = (element: Element) => {
  const { outlineStyle, outlineWidth } = look(element)
  expect([outlineStyle, outlineWidth]).toEqual(["solid", "2px"])
}
const windowSize = async (wide: number, tall: number) => {
  const { innerHeight, innerWidth } = window
  await page.viewport(wide, tall)
  cleanups.push(() => page.viewport(innerWidth, innerHeight))
}
const optionsOf = (labels: ReadonlyArray<string>) =>
  labels.map((label, index) => ({ value: index === 0 ? "long" : `${index}`, label }))
const text: Draw = (h) => Input(h, "text")

it("a textarea grows with its text", async () => {
  styles()
  const textarea = find(await mount([(h) => Input(h, "text", { kind: "textarea" })]), "textarea")
  expect(height(textarea)).toBe(88)
  await userEvent.fill(textarea, "a line\n".repeat(9))
  expect(height(textarea)).toBeGreaterThan(150)
  expect(textarea.scrollHeight).toBe(textarea.clientHeight)
})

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
  styles({ after: ":root { --omega-danger: rgb(9, 0, 0); --omega-border: rgb(0, 9, 0); --omega-border-hover: rgb(0, 0, 9); --omega-speed: 0 }" })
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
  expectRing(input)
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
    await Promise.all(find(form, "[name=text]").getAnimations().map(({ finished }) => finished))
    expect(contrast(input.outlineColor, on)).toBeGreaterThanOrEqual(3)
  })
}

it("a control stays readable in a dark page that declares no color-scheme", async () => {
  styles()
  const input = getComputedStyle(mark(await mount([text], "background: black; color: white"), "input"))
  expect(contrast(input.color, input.backgroundColor)).toBeGreaterThanOrEqual(4.5)
})

it("sets no variable but its own", () => {
  const names = [...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(([, name]) => name)
  expect(names).toContain("--omega-accent")
  expect(names.filter((name) => !name?.startsWith("--omega-"))).toEqual([])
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

it("every choice is at least 44px", async () => {
  styles()
  const form = await mount([
    (h) => Input(h, "maybe", { kind: "radio" }),
    (h) => Input(h, "colors", { kind: "checkboxes" }),
    (h) => Input(h, "terms"),
    (h) => Input(h, "second", { kind: "select" }),
    (h) => Input(h, "cities", { kind: "autocompletemultiple", options: optionsOf(["Rome"]) }),
    (h) => Input(h, "asked", { kind: "multiple" }),
    (h) => Input(h, "color", { kind: "autocomplete" })
  ])
  const targets = (selector: string, count: number) => {
    const found = [...form.querySelectorAll(selector)]
    expect(found.length, selector).toBe(count)
    for (const element of found) expect(height(element), selector).toBeGreaterThanOrEqual(44)
  }
  targets("fieldset label", 4)
  targets("[data-omega-form=checkbox] label", 1)
  targets("button[data-omega-form=clear]", 2)
  targets("[data-omega-form=chip] button", 1)
  expect(width(find(form, "[data-omega-form=chip] button"))).toBeGreaterThanOrEqual(44)
  for (const name of ["Asked", "Color"]) {
    await page.getByRole("combobox", { name }).click()
    await expect.element(page.getByRole("listbox")).toBeVisible()
    targets("[data-omega-form=positioner]:popover-open [role=option]", 2)
    await userEvent.keyboard("{Escape}")
    await expect.poll(() => page.getByRole("listbox").all().length).toBe(0)
  }
})

it("--omega-step", async () => {
  styles()
  const parts = async (step: string) => {
    const form = await mount([(h) => Input(h, "count")], `--omega-step: ${step}`)
    const [less, more] = [...form.querySelectorAll("button[data-omega-form=step]")]
    const whole = box(mark(form, "number"))
    for (const part of form.querySelectorAll("[data-omega-form=number] > :is(input, button)")) {
      if (step === "none" && part.matches("button")) continue
      expect(box(part).left, step).toBeGreaterThanOrEqual(whole.left)
      expect(box(part).right, step).toBeLessThanOrEqual(whole.right)
    }
    return { input: box(find(form, "input")), less: box(less!), more: box(more!) }
  }
  const near = await parts("near")
  expect(near.less.left).toBeGreaterThanOrEqual(near.input.right)
  expect(near.more.left).toBeGreaterThanOrEqual(near.less.right)
  const split = await parts("split")
  expect(split.less.right).toBeLessThanOrEqual(split.input.left)
  expect(split.more.left).toBeGreaterThanOrEqual(split.input.right)
  const stacked = await parts("stacked")
  expect(stacked.more.bottom).toBeLessThanOrEqual(stacked.less.top)
  expect(stacked.less.left).toBeGreaterThanOrEqual(stacked.input.right)
  expect([stacked.more.height, stacked.less.height]).toEqual([24, 24])
  const none = await parts("none")
  expect([none.less.width, none.more.width]).toEqual([0, 0])
})

it("one ring for a number", async () => {
  styles()
  const form = await mount([(h) => Input(h, "count")])
  find(form, "input:not([type=hidden])").focus()
  expectRing(mark(form, "number"))
  expect(look(find(form, "input")).outlineStyle).toBe("none")
})

it("groups show the ring when the keyboard clears them", async () => {
  styles()
  const form = await mount([(h) => Input(h, "maybe", { kind: "radio" })])
  await userEvent.tab()
  await userEvent.tab()
  await expect.element(page.getByRole("button", { name: "Clear Maybe" })).toHaveFocus()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => document.activeElement?.tagName).toBe("FIELDSET")
  expectRing(find(form, "fieldset"))
})

it("groups show no ring while an option is pressed", async () => {
  styles()
  const form = await mount([(h) => Input(h, "maybe", { kind: "radio" })])
  const group = find(form, "fieldset")
  const pressed = new Promise<string>((resolve) => {
    group.addEventListener("focus", () => resolve(getComputedStyle(group).outlineStyle), { once: true })
  })
  await userEvent.click(find(form, "fieldset > label"))
  expect(await pressed).toBe("none")
})

it("groups show no ring after a click", async () => {
  styles()
  const form = await mount([(h) => Input(h, "maybe", { kind: "radio" })])
  await page.getByRole("button", { name: "Clear Maybe" }).click()
  await expect.poll(() => document.activeElement?.tagName).toBe("FIELDSET")
  expect(getComputedStyle(find(form, "fieldset")).outlineStyle).toBe("none")
})

for (const direction of ["ltr", "rtl"]) {
  it(`an error on a group, ${direction}`, async () => {
    styles({ after: ":root { --omega-danger: rgb(9, 0, 0) }" })
    const form = await mount([
      (h) => Input(h, "color", { kind: "radio" }),
      (h) => Input(h, "asked", { kind: "checkboxes" }),
      (h) => Input(h, "terms"),
      (h) => Input(h, "low", { kind: "range" })
    ], `direction: ${direction}`)
    const groups = [...form.querySelectorAll("[data-omega-form=choices], [data-omega-form=checkbox], [data-omega-form=range]")]
    expect(groups.length).toBe(4)
    const firsts = () => groups.map((group) => box(find(group, "input:not([type=hidden])")).left)
    const before = firsts()
    await save.click()
    await expect.poll(() => form.querySelectorAll("[data-omega-form=error]").length).toBe(4)
    expect(firsts()).toEqual(before)
    for (const group of groups) {
      const line = look(group, "::before")
      expect(line.backgroundColor).toBe("rgb(9, 0, 0)")
      expect(line.width).toBe("3px")
      expect(line.height).toBe(`${height(group)}px`)
      expect(direction === "ltr" ? line.left : line.right).toBe("0px")
    }
  })
}

it("a popup takes the tokens around it", async () => {
  styles()
  const form = await mount(
    [(h) => Input(h, "asked", { kind: "multiple" })],
    "color-scheme: dark; --omega-surface: rgb(1, 2, 3)"
  )
  await page.getByRole("combobox").click()
  await expect.element(page.getByRole("listbox")).toBeVisible()
  const popup = look(mark(form, "popup"))
  expect(popup.backgroundColor).toBe("rgb(1, 2, 3)")
  expect(popup.color).toBe("rgb(241, 243, 245)")
})

const expectInWindow = (element: Element) => {
  const { bottom, left, right, top } = box(element)
  expect(left).toBeGreaterThanOrEqual(0)
  expect(right).toBeLessThanOrEqual(window.innerWidth)
  expect(top).toBeGreaterThanOrEqual(0)
  expect(bottom).toBeLessThanOrEqual(window.innerHeight)
}

it("a popup fits a narrow window", async () => {
  await windowSize(320, 600)
  styles()
  for (const kind of ["select", "autocomplete"] as const) {
    const form = await mount([
      kind === "select"
        ? (h) => Input(h, "cities", { kind: "multiple", options: optionsOf(["Rome", word]) })
        : (h) => Input(h, "city", { kind, options: optionsOf(["Rome", word]) })
    ])
    await page.getByRole("combobox").click()
    await expect.element(page.getByRole("option").first()).toBeVisible()
    expectInWindow(mark(form, "popup"))
    await cleanups.pop()?.()
  }
})

it("a long list scrolls", async () => {
  await windowSize(400, 400)
  styles()
  const cities = optionsOf(Array.from({ length: 60 }, (_, index) => `City ${index}`))
  const form = await mount([(h) => Input(h, "cities", { kind: "multiple", options: cities })])
  await page.getByRole("combobox").click()
  await expect.element(page.getByRole("option").first()).toBeVisible()
  const popup = mark(form, "popup")
  await expect.poll(() => box(popup).bottom).toBeLessThanOrEqual(400)
  expectInWindow(popup)
  expect(popup.scrollHeight).toBeGreaterThan(popup.clientHeight)
})

it("right-to-left", async () => {
  styles()
  const form = await mount([
    (h) => Input(h, "maybe", { kind: "select" }),
    (h) => Input(h, "count")
  ], "direction: rtl")
  const middle = (element: Element) => box(element).left + width(element) / 2
  expect(middle(mark(form, "clear"))).toBeLessThan(middle(find(form, "select")))
  for (const step of form.querySelectorAll("[data-omega-form=step]")) {
    expect(box(step).right).toBeLessThanOrEqual(box(find(form, "[name=count]")).left)
  }
})

it("no kind leaves a narrow page", async () => {
  styles()
  rootSize("32px")
  const long = optionsOf([word, "Rome"])
  const draws: ReadonlyArray<Draw> = [
    (h) => Input(h, "text", { kind: "textarea" }),
    (h) => Input(h, "text", { kind: "color" }),
    (h) => Input(h, "city", { kind: "select", options: long }),
    (h) => Input(h, "city", { kind: "radio", options: long }),
    (h) => Input(h, "city", { kind: "autocomplete", options: long }),
    (h) => Input(h, "cities", { kind: "checkboxes", options: long }),
    (h) => Input(h, "cities", { kind: "multiple", options: long }),
    (h) => Input(h, "cities", { kind: "autocompletemultiple", options: long }),
    (h) => Input(h, "terms", { label: word }),
    (h) => Input(h, "count"),
    (h) => Input(h, "count", { kind: "range" }),
    (h) => Input(h, "born", { kind: "date" }),
    (h) => Input(h, "at", { kind: "time" })
  ]
  for (const [index, draw] of draws.entries()) {
    const form = await mount([draw], "width: 320px")
    expect(form.scrollWidth, `field ${index}`).toBeLessThanOrEqual(form.clientWidth)
  }
})

it("a slider stays usable beside a long value", async () => {
  styles()
  rootSize("32px")
  const form = await mount([(h) => Input(h, "third", { kind: "range" })], "width: 320px")
  const slider = find(form, "[name=third]")
  expect(width(slider)).toBeGreaterThanOrEqual(150)
  expect(height(slider)).toBeGreaterThanOrEqual(44)
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth)
})

it("a control keeps its width with the ×, which stays over its end", async () => {
  const options = optionsOf(["Paris", "Rome"])
  const kinds: ReadonlyArray<readonly [Draw, string]> = [
    [(h) => Input(h, "maybe", { kind: "select" }), "select"],
    [(h) => Input(h, "second", { kind: "radio" }), "fieldset"],
    [(h) => Input(h, "city", { kind: "autocomplete", options }), "input"]
  ]
  styles({ after: ".narrow :is(select, fieldset, input) { width: 200px }" })
  for (const [name, expected] of [["", 600], ["narrow", 200]] as const) {
    for (const [draw, selector] of kinds) {
      const form = await mount([draw], "width: 600px; --omega-width-field: 100%")
      form.className = name
      const control = box(find(form, selector))
      const clear = box(mark(form, "clear"))
      expect.soft(control.width, `${name} ${selector}`).toBe(expected)
      expect.soft(clear.right, `${name} ${selector}`).toBeLessThanOrEqual(control.right)
      expect.soft(clear.right, `${name} ${selector}`).toBeGreaterThanOrEqual(control.right - 30)
      expect.soft(clear.top, `${name} ${selector}`).toBeGreaterThanOrEqual(control.top)
      await cleanups.pop()?.()
    }
  }
})

it("the step buttons have a surface of their own", async () => {
  styles({ after: ":root { --omega-speed: 0 }" })
  const plain = mark(await mount([(h) => Input(h, "count")]), "step")
  expect(look(plain).backgroundColor).toBe("rgba(0, 0, 0, 0)")
  await cleanups.pop()?.()
  const own = "--omega-step-surface: rgb(1, 2, 3); --omega-surface-hover: rgb(4, 5, 6)"
  const step = mark(await mount([(h) => Input(h, "count")], own), "step")
  expect(look(step).backgroundColor).toBe("rgb(1, 2, 3)")
  await userEvent.hover(step)
  expect(look(step).backgroundColor).toBe("rgb(4, 5, 6)")
  await cleanups.pop()?.()
  const off = mark(await mount([(h) => Input(h, "count", { attrs: { disabled: "" } })], own), "step")
  expect(look(off).backgroundColor).toBe("rgba(0, 0, 0, 0)")
})

it("a chip has the ring too", async () => {
  styles()
  const form = await mount([(h) => Input(h, "cities", { kind: "autocompletemultiple", options: optionsOf(["Paris", "Rome"]) })])
  find(form, "input:not([type=hidden])").focus()
  await userEvent.keyboard("{ArrowLeft}")
  await expect.poll(() => document.activeElement).toBe(mark(form, "chip"))
  expectRing(mark(form, "chip"))
})

const failed = async (style?: string) => {
  const form = await mount([text], style)
  await save.click()
  await expect.element(page.getByRole("alert")).not.toBeEmptyDOMElement()
  return form
}

const sides = ["block-start", "inline-end", "block-end", "inline-start"] as const
const borderOf = (element: Element, side: typeof sides[number]) => {
  const style = look(element)
  return ["width", "style", "color"].map((part) => style.getPropertyValue(`border-${side}-${part}`)).join(" ")
}

it("each side of the border", async () => {
  styles({ after: ":root { --omega-danger: rgb(9, 0, 0) }" })
  for (const side of sides) {
    const own = `--omega-errors-border-${side}: 4px solid rgb(0, 0, 9)`
    const one = mark(await failed(own), "errors")
    for (const each of sides) {
      expect(borderOf(one, each), `${side}: ${each}`).toBe(each === side ? "4px solid rgb(0, 0, 9)" : "1px solid rgb(9, 0, 0)")
    }
    await cleanups.pop()?.()
    const only = mark(await failed(`--omega-errors-border: 0 none; ${own}`), "errors")
    expect(sides.filter((each) => !borderOf(only, each).startsWith("0px none"))).toEqual([side])
    await cleanups.pop()?.()
  }
})

it("one danger colour for all", async () => {
  styles()
  const form = await failed("--omega-danger: rgb(9, 0, 0)")
  for (const side of sides) expect(borderOf(mark(form, "errors"), side)).toBe("1px solid rgb(9, 0, 0)")
  expect(look(mark(form, "errors-title")).color).toBe("rgb(9, 0, 0)")
})

it("surface, text, title, link, radius, padding, shadow", async () => {
  styles()
  const form = await failed(`
    --omega-errors-surface: rgb(1, 1, 1);
    --omega-errors-text: rgb(2, 2, 2);
    --omega-errors-title: rgb(3, 3, 3);
    --omega-errors-link: rgb(4, 4, 4);
    --omega-errors-radius: 5px;
    --omega-errors-padding: 6px;
    --omega-errors-shadow: rgb(7, 7, 7) 0px 0px 7px 0px;
  `)
  const errors = look(mark(form, "errors"))
  expect(errors.backgroundColor).toBe("rgb(1, 1, 1)")
  expect(errors.color).toBe("rgb(2, 2, 2)")
  expect(look(mark(form, "errors-title")).color).toBe("rgb(3, 3, 3)")
  expect(look(mark(form, "errors-link")).color).toBe("rgb(4, 4, 4)")
  expect(errors.borderStartStartRadius).toBe("5px")
  expect(errors.paddingInlineStart).toBe("6px")
  expect(errors.boxShadow).toBe("rgb(7, 7, 7) 0px 0px 7px 0px")
})

it("a custom summary", async () => {
  styles()
  for (const marked of [false, true]) {
    const Own = OmegaForm.init({
      errors: (h, { title }) => h.div.attrs({ class: "own", "data-omega-form": marked ? "errors" : undefined }).children(title)
    }).make("OwnForm", Schema.Struct({ text: Schema.NonEmptyString }))
    const { close, element } = await mountForm((h) =>
      Own.Form(h, { view: ({ root, submit }) => root(h.form).children(Own.Errors(h), submit(h.button).children("Save")) })
    )
    cleanups.push(close)
    await save.click()
    await expect.element(page.getByRole("alert")).not.toBeEmptyDOMElement()
    for (const part of marked ? [mark(element, "summary")] : [mark(element, "summary"), find(element, ".own")]) {
      const { backgroundColor, borderBlockStartWidth, padding } = look(part)
      expect([borderBlockStartWidth, padding, backgroundColor]).toEqual(["0px", "0px", "rgba(0, 0, 0, 0)"])
    }
    if (marked) expect(look(find(element, ".own")).borderBlockStartWidth).toBe("1px")
    await cleanups.pop()?.()
  }
})

it("the ring of the summary", async () => {
  styles()
  const first = mark(await failed(), "summary")
  await expect.poll(() => document.activeElement).toBe(first)
  expectRing(first)
  await cleanups.pop()?.()
  const form = await mount([text])
  find(form, "input:not([type=hidden])").focus()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => document.activeElement).toBe(mark(form, "summary"))
  expectRing(mark(form, "summary"))
})

it("the ring of the summary has the corners of its box", async () => {
  styles({ after: ".round { --omega-radius: 9px } .square { --omega-errors-radius: 0 }" })
  for (const [name, radius] of [["round", "9px"], ["round square", "0px"]] as const) {
    const form = await failed()
    form.className = name
    expect(look(mark(form, "summary")).borderRadius).toBe(radius)
    expect(look(mark(form, "errors")).borderRadius).toBe(radius)
    await cleanups.pop()?.()
  }
})

for (const scheme of ["light", "dark"]) {
  it(`contrast of the summary in ${scheme}`, async () => {
    styles()
    const form = await failed(`color-scheme: ${scheme}; background: Canvas`)
    const { backgroundColor } = look(mark(form, "errors"))
    expect(backgroundColor).not.toBe("rgba(0, 0, 0, 0)")
    for (const part of ["errors", "errors-title", "errors-link"]) {
      expect(contrast(look(mark(form, part)).color, backgroundColor), part).toBeGreaterThanOrEqual(4.5)
    }
  })
}

it("hover is quick to come and slow to go", async () => {
  styles()
  const form = await mount([
    text,
    (h) => Input(h, "count"),
    (h) => Input(h, "maybe", { kind: "radio" }),
    (h) => Input(h, "terms")
  ])
  const targets = [
    find(form, "[name=text]"),
    mark(form, "number"),
    find(form, "[data-omega-form=choices] > label"),
    mark(form, "checkbox"),
    mark(form, "submit")
  ]
  for (const target of targets) {
    const { dataset: { omegaForm: omega } } = target
    const rest = look(target)
    expect(rest.transitionDuration, omega).toBe("0.3s")
    await userEvent.hover(target)
    expect(rest.transitionDuration, omega).toBe("0.125s")
  }
  for (const element of form.querySelectorAll("*")) {
    const { transitionDuration, transitionProperty } = look(element)
    if (transitionDuration === "0s") continue
    expect(transitionProperty).not.toContain("all")
    expect(transitionProperty).not.toContain("outline")
  }
})

for (const [scheme, rest] of [["light", "rgb(0, 0, 0)"], ["dark", "rgb(255, 255, 255)"]] as const) {
  it(`submit is black or white, and the pointer visibly changes it: ${scheme}`, async () => {
    styles({ after: ":root { --omega-speed: 0 }" })
    const submit = mark(await mount([text], `color-scheme: ${scheme}`), "submit")
    expect(look(submit).backgroundColor).toBe(rest)
    await userEvent.hover(submit)
    const { backgroundColor, color } = look(submit)
    expect(contrast(rest, backgroundColor)).toBeGreaterThanOrEqual(1.3)
    expect(contrast(color, backgroundColor)).toBeGreaterThanOrEqual(4.5)
  })
}

it("the focus ring grows out, up to the border of a field and away from a button", async () => {
  styles()
  const form = await mount([text])
  const input = mark(form, "input")
  input.focus()
  expectRing(input)
  const ring = input.getAnimations().find((animation) => animation instanceof CSSAnimation)
  if (ring === undefined) throw new Error("the ring doesn't move")
  ring.pause()
  ring.currentTime = 0
  expect([look(input).outlineColor, look(input).outlineOffset]).toEqual(["rgba(0, 0, 0, 0)", "-2px"])
  ring.currentTime = 110
  expect(look(input).outlineOffset).toBe("0px")
  expect(ring.effect?.getComputedTiming().duration).toBe(200)
  ring.finish()
  expect([look(input).outlineColor, look(input).outlineOffset]).toEqual(["rgb(0, 0, 0)", "0px"])
  await userEvent.keyboard("{Tab}")
  expectRing(mark(form, "submit"))
  await expect.poll(() => look(mark(form, "submit")).outlineOffset).toBe("2px")
})

it("the focus ring is immediate with --omega-speed at 0", async () => {
  styles({ after: ":root { --omega-speed: 0 }" })
  const input = mark(await mount([text]), "input")
  input.focus()
  expect(look(input).outlineColor).toBe("rgb(0, 0, 0)")
})

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

it("a popup fades before it closes", async () => {
  styles()
  const form = await mount([(h) => Input(h, "asked", { kind: "multiple" })], "--omega-speed: 4")
  const popup = await openPopup(form)
  await expect.poll(() => look(popup).opacity, { timeout: 5000 }).toBe("1")
  await userEvent.keyboard("{Escape}")
  const isOpen = () => mark(form, "positioner").matches(":popover-open")
  let faded = false
  for (let index = 0; index < 300 && isOpen(); index++) {
    const opacity = Number(look(popup).opacity)
    if (opacity > 0 && opacity < 1) faded = true
    await frame()
  }
  expect(faded).toBe(true)
  expect(isOpen()).toBe(false)
})

it("the highlighted option has the accent", async () => {
  styles()
  const form = await mount([(h) => Input(h, "asked", { kind: "multiple" })], "--omega-accent: rgb(1, 2, 3); --omega-on-accent: rgb(4, 5, 6)")
  await openPopup(form)
  await userEvent.keyboard("{ArrowDown}")
  await expect.poll(() => form.querySelectorAll("[data-highlighted]").length).toBe(1)
  const { backgroundColor, color } = look(find(form, "[data-highlighted]"))
  expect([backgroundColor, color]).toEqual(["rgb(1, 2, 3)", "rgb(4, 5, 6)"])
})

const openPopup = async (form: Element) => {
  await page.getByRole("combobox").click()
  await expect.element(page.getByRole("listbox")).toBeVisible()
  return mark(form, "popup")
}

const mountSaving = async (style?: string) => {
  const Saving = OmegaForm.init().make("SavingForm", Schema.Struct({ text: Schema.String }), { save: () => SaveForever.make() })
  const { close, element } = await mountForm(
    (h) => Saving.Form(h, { view: ({ root, submit }) => root(h.form).children(submit(h.button).children("Save")) }),
    style === undefined ? {} : { style }
  )
  cleanups.push(close)
  await save.click()
  const submit = mark(element, "submit")
  await expect.poll(() => submit.hasAttribute("data-loading")).toBe(true)
  return submit
}

const running = () => document.getAnimations().filter(({ playState }) => playState === "running")

it("the spinner turns while saving", async () => {
  styles()
  const submit = await mountSaving()
  const spinners = submit.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSAnimation)
  expect(spinners.map(({ playState }) => playState)).toEqual(["running"])
  expect(spinners.map(({ effect }) => effect instanceof KeyframeEffect && effect.pseudoElement)).toEqual(["::after"])
})

it("an error and the summary fade in once", async () => {
  styles()
  const form = await mount([(h) => Input(h, "echo")])
  const started: Array<string> = []
  form.addEventListener("animationstart", ({ animationName, target }) => {
    if (animationName !== "omega-form-appear") return
    if (target instanceof HTMLElement) started.push(target.dataset.omegaForm ?? "")
  })
  await save.click()
  const error = mark(form, "error")
  await expect.poll(() => started).toEqual(["error", "errors"])
  await userEvent.type(find(form, "input"), "ab")
  await expect.poll(() => error.textContent).toBe("Not ab")
  await frame()
  await frame()
  expect(mark(form, "error")).toBe(error)
  expect(started).toEqual(["error", "errors"])
})

it("an error and the summary open from no height, and the summary does not reopen on blur", async () => {
  styles()
  const form = await mount([text])
  const opened: Array<[string, number]> = []
  form.addEventListener("animationstart", ({ animationName, target }) => {
    if (animationName !== "omega-form-open" || !(target instanceof HTMLElement)) return
    for (const animation of target.getAnimations()) {
      animation.pause()
      animation.currentTime = 0
    }
    opened.push([target.dataset.omegaForm ?? "", target.getBoundingClientRect().height])
    expect.soft(look(target).overflowY).toBe("clip")
    for (const animation of target.getAnimations()) animation.finish()
  })
  await save.click()
  const summary = mark(form, "summary")
  await expect.poll(() => document.activeElement).toBe(summary)
  expect(opened).toHaveLength(2)
  expect(Object.fromEntries(opened)).toEqual({ error: 0, summary: 0 })
  expect(mark(form, "error").getBoundingClientRect().height).toBeGreaterThan(10)
  expect(summary.getBoundingClientRect().height).toBeGreaterThan(50)
  await userEvent.click(find(summary, "a"))
  await expect.poll(() => document.activeElement).toBe(find(form, "input"))
  await frame()
  await frame()
  expect(opened).toHaveLength(2)
})

it("an error element starts empty and takes no space until filled, or reserves space without shift", async () => {
  styles()
  const plain = await mount([text, (h) => Input(h, "free")])
  const empty = mark(plain, "error")
  expect(empty.matches(":empty")).toBe(true)
  expect(empty.getBoundingClientRect().height).toBe(0)
  expect(running()).toEqual([])
  await cleanups.pop()?.()
  await cleanups.pop()?.()

  styles({
    after: `
      [data-omega-form="error"] { min-height: 1lh; margin-block-start: var(--omega-space-1); }
      [data-omega-form="error"]:not(:empty) { animation-name: omega-form-appear; }
    `
  })
  const reserved = await mount([text, (h) => Input(h, "free")])
  const second = find(reserved, "[name=free]")
  const before = second.getBoundingClientRect().top
  await save.click()
  await expect.poll(() => mark(reserved, "error").textContent).toBe("Enter a value")
  expect(second.getBoundingClientRect().top).toBe(before)
})

it("the summary is all on the screen once open", async () => {
  await windowSize(400, 300)
  styles()
  const form = await mount([text, (h) => Input(h, "terms"), (h) => Input(h, "asked", { kind: "checkboxes" }), (h) => Input(h, "low")])
  await save.click()
  const summary = mark(form, "summary")
  await expect.poll(() => document.activeElement).toBe(summary)
  await expect.poll(() => form.getAnimations({ subtree: true })).toEqual([])
  const { bottom, height, top } = summary.getBoundingClientRect()
  expect(height).toBeGreaterThan(50)
  expect(top).toBeGreaterThanOrEqual(0)
  expect(bottom).toBeLessThanOrEqual(innerHeight)
})

for (const [name, reduced, style] of [
  ["with reduced motion", true, ""],
  ["with --omega-speed: 0", false, "--omega-speed: 0"]
] as const) {
  it(`no motion ${name}`, async () => {
    await reducedMotion(reduced)
    cleanups.push(() => reducedMotion(false))
    styles()
    const form = await mount([text, (h) => Input(h, "asked", { kind: "multiple" })], style)
    await userEvent.hover(find(form, "[name=text]"))
    expect(running()).toEqual([])
    await openPopup(form)
    expect(running()).toEqual([])
    await userEvent.keyboard("{Escape}")
    await save.click()
    await expect.poll(() => form.querySelectorAll("[data-omega-form=error]:not(:empty)").length).toBe(2)
    expect(running()).toEqual([])
    await cleanups.pop()?.()
    const submit = await mountSaving(style)
    expect(running()).toEqual([])
    expect(look(submit, "::after").content).toBe('""')
  })
}

it("nothing disabled reacts to the pointer", async () => {
  // Without transitions, or a change would show only later.
  styles({ after: ":root { --omega-speed: 0 }" })
  const attrs = { disabled: "" } as const
  const submit = await mountSaving()
  const form = await mount([
    (h) => Input(h, "count", { attrs }),
    (h) => Input(h, "maybe", { kind: "radio", attrs }),
    (h) => Input(h, "terms", { attrs })
  ])
  const targets = [
    mark(form, "number"),
    mark(form, "step"),
    find(form, "[data-omega-form=choices] > label"),
    mark(form, "clear"),
    mark(form, "checkbox"),
    submit
  ]
  for (const target of targets) {
    const colors = () => {
      const { backgroundColor, borderBlockStartColor, color } = look(target)
      return [backgroundColor, borderBlockStartColor, color]
    }
    const before = colors()
    await userEvent.hover(target, { force: true })
    expect(target.matches(":hover")).toBe(true)
    expect.soft(colors(), target.dataset.omegaForm).toEqual(before)
  }
})

it("the whole row of a checkbox ticks it", async () => {
  styles()
  const form = await mount([(h) => Input(h, "terms")])
  const row = mark(form, "checkbox")
  const input = page.getByRole("checkbox")
  await userEvent.click(row, { position: { x: 2, y: 2 } })
  await expect.element(input).toBeChecked()
  await userEvent.click(row, { position: { x: 14, y: 22 } })
  await expect.element(input).not.toBeChecked()
})

const Trips = OmegaForm.init().make("TripsForm", Schema.Struct({
  trips: Schema.Array(Schema.Struct({ city: Schema.String, stops: Schema.Array(Schema.String) }))
}))

const mountTrips = async (style?: string) => {
  const mounted = await mountForm(
    (h) =>
      Trips.Form(h, {
        props: { initial: { trips: [{ city: "Rome", stops: [word] }] } },
        view: ({ array, root, submit }) => {
          const trips = array("trips")
          return root(h.form).children(
            trips.rows.map((trip) => {
              const stops = array(`${trip.path}.stops`)
              return trip.root(h.fieldset).children(
                trip.title(h.legend).children(`Trip ${word}`),
                Trips.Input(h, `${trip.path}.city`),
                stops.rows.map((stop) =>
                  stop.root(h.div).children(
                    stop.title(h.h3).children("Stop"),
                    Trips.Input(h, stop.path, { label: word }),
                    stop.remove(h.button).children("Remove")
                  )
                ),
                stops.add(h.button).children(`Add ${word}`),
                trip.remove(h.button).children(`Remove ${word}`)
              )
            }),
            trips.add(h.button).children("Add another trip"),
            Trips.Status(h),
            submit(h.button).children("Save")
          )
        }
      }),
    style === undefined ? {} : { style }
  )
  cleanups.push(mounted.close)
  return mounted.element
}

it("the buttons of the rows are at least 44px, and quieter than submit", async () => {
  styles({ after: ":root { --omega-speed: 0 }" })
  const form = await mountTrips()
  for (const size of ["16px", "8px"]) {
    rootSize(size)
    for (const value of ["row-remove", "row-add"]) expect(height(mark(form, value)), value).toBeGreaterThanOrEqual(44)
  }
  const strong = look(mark(form, "submit")).backgroundColor
  for (const value of ["row-remove", "row-add"]) {
    const button = mark(form, value)
    expect(look(button).backgroundColor, value).not.toBe(strong)
    expect(contrast(look(button).color, look(mark(form, "input")).backgroundColor), value).toBeGreaterThanOrEqual(4.5)
  }
})

it("a row has a border, and the ring when it takes the focus", async () => {
  styles()
  const form = await mountTrips()
  const row = mark(form, "row")
  expect([look(row).borderBlockStartStyle, look(row).borderBlockStartWidth]).toEqual(["solid", "1px"])
  expect(look(row).paddingInlineStart).toBe("12px")
  await userEvent.keyboard("{Tab}")
  row.focus()
  expectRing(row)
  for (const value of ["row-remove", "row-add"]) {
    await userEvent.keyboard("{Tab}")
    mark(form, value).focus()
    expectRing(mark(form, value))
  }
  await userEvent.click(row, { position: { x: 4, y: 60 } })
  expect(document.activeElement).toBe(row)
  expect(look(row).outlineStyle).toBe("none")
})

it("rows inside rows don't leave a narrow page", async () => {
  styles()
  const form = await mountTrips("width: 320px")
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth)
  rootSize("32px")
  expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth)
})

it("nothing in a row reacts to the pointer while the form saves", async () => {
  styles({ after: ":root { --omega-speed: 0 }" })
  const form = await mountTrips()
  for (const value of ["row-remove", "row-add"]) {
    const button = mark(form, value)
    const colors = () => [look(button).backgroundColor, look(button).borderBlockStartColor]
    button.toggleAttribute("disabled", true)
    const before = colors()
    await userEvent.hover(button, { force: true })
    expect(colors(), value).toEqual(before)
    button.toggleAttribute("disabled", false)
    await userEvent.unhover(button)
    await userEvent.hover(button)
    expect(colors(), value).not.toEqual(before)
  }
})

const City = Schema.Struct({ city: Schema.String })
const Generated = OmegaForm.init().make("GeneratedForm", Schema.Struct({
  name: Schema.String,
  address: Schema.NullOr(City),
  billing: Schema.NullOr(City),
  contact: City,
  people: Schema.Array(Schema.Struct({ home: City })),
  note: Schema.String
}))

const mountGenerated = async ({ long = false, style }: { readonly long?: boolean; readonly style?: string } = {}) => {
  const named = long ? { address: word, billing: word, contact: word, people: word, "people.home": word } : {}
  const mounted = await mountForm(
    (h) =>
      Generated.Form(h, {
        props: { initial: { address: { city: "" }, contact: { city: "" }, people: [{ home: { city: "" } }] } },
        view: ({ root }) => root(h.form).children(Generated.AutoGen(h, { labelMap: named }))
      }),
    style === undefined ? {} : { style }
  )
  cleanups.push(mounted.close)
  return mounted.element
}

it("sections and lists don't leave a narrow page", async () => {
  styles()
  const form = await mountGenerated({ long: true, style: "width: 320px" })
  for (const size of ["16px", "32px"]) {
    rootSize(size)
    expect(form.scrollWidth, size).toBeLessThanOrEqual(form.clientWidth)
  }
})

it("the titles of rows, sections and lists stand out from the labels", async () => {
  styles()
  const form = await mountGenerated()
  const weight = (value: string) => Number(look(mark(form, value)).fontWeight)
  for (const value of ["row-title", "section-title", "list-title"]) expect(weight(value), value).toBeGreaterThan(weight("label"))
})

it("the buttons of sections look like the ones of rows", async () => {
  styles({ after: ":root { --omega-speed: 0 }" })
  const form = await mountGenerated()
  const pairs = [["section-add", "row-add"], ["section-remove", "row-remove"]] as const
  for (const size of ["8px", "16px"]) {
    rootSize(size)
    for (const [own, row] of pairs) {
      expect(height(mark(form, own)), own).toBeGreaterThanOrEqual(height(mark(form, row)))
    }
  }
  const colors = (element: Element) => {
    const { backgroundColor, borderBlockStartColor, borderStartStartRadius, color } = look(element)
    return [backgroundColor, borderBlockStartColor, borderStartStartRadius, color]
  }
  await userEvent.keyboard("{Tab}")
  for (const [own, row] of pairs) {
    const [one, other] = [mark(form, own), mark(form, row)]
    expect(colors(one), own).toEqual(colors(other))
    await userEvent.hover(other)
    const hovered = colors(other)
    await userEvent.hover(one)
    expect(colors(one), `${own} hovered`).toEqual(hovered)
    await userEvent.unhover(one)
    other.focus()
    const ring = look(other).outline
    one.focus()
    expectRing(one)
    expect(look(one).outline, own).toBe(ring)
    one.toggleAttribute("disabled", true)
    other.toggleAttribute("disabled", true)
    expect(colors(one), `${own} disabled`).toEqual(colors(other))
    await userEvent.hover(one, { force: true })
    expect(colors(one), `${own} disabled and hovered`).toEqual(colors(other))
  }
})

it("a section has the border of a row, and the ring when it takes the focus", async () => {
  styles()
  const form = await mountGenerated()
  const section = find(form, "[data-omega-form=section][tabindex]")
  const edges = (element: Element) => {
    const { borderBlockStart, borderStartStartRadius, marginBlockEnd, minWidth, padding } = look(element)
    return [borderBlockStart, borderStartStartRadius, marginBlockEnd, minWidth, padding]
  }
  expect(edges(section)).toEqual(edges(mark(form, "row")))
  await userEvent.keyboard("{Tab}")
  section.focus()
  expectRing(section)
})

it("a box has the same room under its last child as at its sides", async () => {
  styles()
  const form = await mountGenerated()
  const boxes = [...form.querySelectorAll("[data-omega-form=section], [data-omega-form=row]")]
  const under = boxes.map((around) => Math.round(box(around).bottom - box(around.lastElementChild!).bottom))
  const beside = boxes.map((around) => Math.round(box(around.lastElementChild!).left - box(around).left))
  expect(boxes.map((around) => around.lastElementChild!.getAttribute("data-omega-form"))).toContain("field")
  expect(under).toEqual(beside)
})

it("generated blocks are as far apart as hand-written fields", async () => {
  styles()
  const form = await mountGenerated()
  const blocks = [...find(form, "form > div").children].flatMap((block) =>
    block.matches("div:not([data-omega-form])") ? [...block.children] : [block]
  )
  const gaps = blocks.slice(1).map((block, index) => Math.round(box(block).top - box(blocks[index]!).bottom))
  expect(blocks.map((block) => block.getAttribute("data-omega-form"))).toEqual(
    ["field", "section", "section-add", "section", "list-title", "row", "row-add", "field"]
  )
  expect(gaps).toEqual([16, 16, 16, 16, 4, 16, 16])
})
