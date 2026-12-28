import { lazyKitInRenderer } from "../../src/oxlint/rules/lazy-kit-in-renderer.ts"
import { noControlInParagraph } from "../../src/oxlint/rules/no-control-in-paragraph.ts"
import { rendererComplete } from "../../src/oxlint/rules/renderer-complete.ts"
import { wrapperComplete } from "../../src/oxlint/rules/wrapper-complete.ts"
import { tester } from "./tester.ts"

const all = "{ error, errorId, hint, hintId, id, label, labelBeside, labelId, optional, tip, tipId }"
const init = (wrapper: string) => `OmegaForm.init({ wrapper: ${wrapper} })`

// The wrapper of stories/customization/wrapper.ts.
const tipLine = "tip === undefined ? null : h.p.attrs({ id: tipId }).children(tip)"
const hintLine = `hint === undefined ? null : h.p.attr("id", hintId).children(hint)`
const body = ({ control = "control", hint = hintLine, tip = tipLine } = {}) => `{
  const name = h.label.attrs({ id: labelId, for: id }).children(label, optional === undefined ? null : optional)
  return h.section(
    labelBeside ? null : name,
    ${hint},
    ${control},
    error === undefined ? null : h.p.attrs({ id: errorId }).children(error),
    ${tip}
  )
}`

const fromField = `h.section(
  h.label.attrs({ id: f.labelId, for: f.id }).children(f.label, f.optional),
  h.p.attr("id", f.hintId).children(f.hint),
  control,
  h.p.attr("id", f.errorId).children(f.error),
  h.p.attr("id", f.tipId).children(f.tip)
)`

tester.run("wrapper-complete", wrapperComplete, {
  valid: [
    init(`(h, ${all}, control) => ${body()}`),
    init(`(h, f, control) => ${fromField}`),
    init(`(h, f, control) => { const ${all} = f; ${body().slice(1)}`),
    init("(h, f, control) => draw(h, f, control)"),
    init("(...all) => draw(...all)"),
    init("(h, { label, ...rest }, control) => h.div(label, drawRest(rest), control)"),
    "App.init({ wrapper: shared })",
    "Markdown.extend({ wrapper: (content) => content.trim() })"
  ],
  invalid: [
    {
      code: init(`(h, ${all}, control) => ${body({ tip: "null" })}`),
      errors: [{ messageId: "incomplete", data: { missing: "`tip`, `tipId`" } }]
    },
    {
      code: `form.extend({ wrapper: (h, ${all}, control) => ${body({ tip: "null" })} })`,
      errors: [{ messageId: "incomplete", data: { missing: "`tip`, `tipId`" } }]
    },
    {
      code: init(`(h, ${all}, control) => ${body({ hint: "h.p({ id: hintId })" })}`),
      errors: [{ messageId: "incomplete", data: { missing: "`hint`" } }]
    },
    {
      code: init(`(h, ${all}) => ${body({ control: "null" })}`),
      errors: [{ messageId: "incomplete", data: { missing: "the control" } }]
    },
    {
      code: init(`(h, f, control) => ${fromField.replace("f.hintId", "undefined").replace("  control,\n", "")}`),
      errors: [{ messageId: "incomplete", data: { missing: "`hintId`, the control" } }]
    }
  ]
})

tester.run("no-control-in-paragraph", noControlInParagraph, {
  valid: [
    init("(h, f, control) => h.div(control)"),
    init("(h, { hint }, control) => h.div(h.p(hint), control)")
  ],
  invalid: ["h.p(control)", `h.p.class("x").children(control)`, "h.p(h.span(control))"].map((drawing) => ({
    code: init(`(h, f, control) => ${drawing}`),
    errors: [{ messageId: "paragraph" }]
  }))
})

const renderer = (render: string) => `const custom = OmegaForm.renderer<number>(${render})`

tester.run("renderer-complete", rendererComplete, {
  valid: [
    renderer("(h, f) => f.wrap(f.control(h.input))"),
    renderer("(h, f) => f.wrap(Stars(h, { props: { attrs: f.attrs } }))"),
    renderer("(h, { wrap, control }) => wrap(control(h.input))"),
    renderer("(h, f) => draw(h, f)"),
    renderer(`(h, f) => h.div(
      h.label.attr("for", f.id).children(f.label),
      h.p.attr("id", f.hintId),
      f.control(h.input),
      h.p.attr("id", f.errorId),
      h.p.attr("id", f.tipId)
    )`),
    "OmegaForm.renderer(drawStars)"
  ],
  invalid: [
    {
      code: renderer("(h, f) => f.wrap(h.input)"),
      errors: [{ messageId: "incomplete", data: { missing: "`control`" } }]
    },
    {
      code: renderer("(h, f) => h.div(f.control(h.input))"),
      errors: [{ messageId: "incomplete", data: { missing: "`label`, `id`, `hintId`, `errorId`, `tipId`" } }]
    }
  ]
})

const control = "OmegaForm.renderer((h, f) => f.wrap(f.control(h.input)))"

tester.run("lazy-kit-in-renderer", lazyKitInRenderer, {
  valid: [
    `import { Combobox } from "effect/ui/kit"\nCombobox(h, {})`,
    `import { Switch } from "effect/ui/kit"\n${control}`,
    `import type { Combobox } from "effect/ui/kit"\n${control}`,
    `import { type Combobox, Switch } from "effect/ui/kit"\n${control}`,
    `import * as Kit from "effect/ui/kit"\nKit.Switch(h, {})\n${control}`,
    `import { Select } from "./kit.ts"\n${control}`,
    `const Picker = Component.lazy("Picker", () => import("./picker.ts").then((m) => m.Picker))\n${control}`
  ],
  invalid: [
    {
      code: `import { Combobox, Popover, Switch } from "effect/ui/kit"\n${control}`,
      errors: [{ messageId: "eager", data: { names: "`Combobox`, `Popover`" } }]
    },
    {
      code: `import { Calendar as Month } from "effect/ui/kit"\n${control}`,
      errors: [{ messageId: "eager", data: { names: "`Calendar`" } }]
    },
    {
      code: `import * as Kit from "effect/ui/kit"\nKit.Select(h, {})\n${control}`,
      errors: [{ messageId: "eager", data: { names: "`Select`" } }]
    }
  ]
})
