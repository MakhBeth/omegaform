import { expect, it } from "vitest"
import config from "../../oxlint.json" with { type: "json" }
import plugin from "../../src/oxlint/index.ts"
import { errorsBeforeButtons } from "../../src/oxlint/rules/errors-before-buttons.ts"
import { noDisabledSubmit } from "../../src/oxlint/rules/no-disabled-submit.ts"
import { noMakeInView } from "../../src/oxlint/rules/no-make-in-view.ts"
import { requireErrorsOnLargeForm } from "../../src/oxlint/rules/require-errors-on-large-form.ts"
import { requireRootPart } from "../../src/oxlint/rules/require-root-part.ts"
import { requireStatusWithSave } from "../../src/oxlint/rules/require-status-with-save.ts"
import { drawn, input, page, tester } from "./tester.ts"

tester.run("require-root-part", requireRootPart, {
  valid: [
    page("root(h.form).children()"),
    page("box(h.form).children()", { parts: "{ root: box }" }),
    page("parts.root(h.form).children()", { parts: "parts" }),
    page("{ const { root } = parts; return root(h.form).children() }", { parts: "parts" }),
    page("h.div(fields(h))"),
    page("draw(parts)", { parts: "parts" }),
    page("frame(root)"),
    page("frame(parts.root).children()", { parts: "parts" }),
    page("frame({ root: parts.root })", { parts: "parts" }),
    `import { Form } from "effect/ui/kit"\nForm(h, { view: () => h.div() })`,
    `import * as Kit from "effect/ui/kit"\nKit.Form(h, { view: () => h.div() })`,
    `import * as Kit from "effect/ui/kit"\nconst { Form } = Kit\nForm(h, { view: () => h.div() })`,
    "A.Form(h, { view: drawView })"
  ],
  invalid: [
    { code: page("h.div()"), errors: [{ messageId: "missing" }] },
    { code: page("h.div(Stars(h, {}))"), errors: [{ messageId: "missing" }] },
    {
      code: "const { Form } = form.make('A', S)\nForm(h, { view() { return h.div() } })",
      errors: [{ messageId: "missing" }]
    },
    {
      code: "const { Form: Signup } = form.make('A', S)\nSignup(h, { view: () => h.div() })",
      errors: [{ messageId: "missing" }]
    },
    {
      // The `root` of a row isn't the one of the form.
      code: page("h.div(array('people').rows.map(({ root }) => root(h.div)))"),
      errors: [{ messageId: "missing" }]
    }
  ]
})

tester.run("no-make-in-view", noMakeInView, {
  valid: [
    `const A = form.make("A", S)`,
    `const pageOf = (name) => { const A = form.make("A", S); return { view: (h) => A.Form(h, {}) } }`,
    "const Page = { view: (h) => Save.make({ signup }) }",
    `const Page = { view: (h) => Plan.make("Free", "Pro") }`,
    `import { Command } from "effect/ui"\nconst Page = { view: (h) => Command.make("x", {}) }`,
    `import { Array as Arr } from "effect"\nconst Page = { view: (h) => Arr.make("Free", "Pro") }`
  ],
  invalid: [
    { code: `const Page = { view: (h) => form.make("A", S).Form(h, {}) }`, errors: [{ messageId: "inView" }] },
    { code: `const Page = { view() { return form.make("A", S) } }`, errors: [{ messageId: "inView" }] },
    { code: `const draw = (h, f) => { const A = form.make("A", S) }`, errors: [{ messageId: "inView" }] },
    { code: `const draw = (h) => OmegaForm.init().make("A", S, { save })`, errors: [{ messageId: "inView" }] }
  ]
})

tester.run("no-disabled-submit", noDisabledSubmit, {
  valid: [
    drawn(`submit(h.button).children("Save")`),
    drawn(`h.button.disabled(true).children("Later")`, `submit(h.button).children("Save")`),
    drawn(`submit(h.button).attrs({ class: "primary" })`)
  ],
  invalid: [
    "submit(h.button).disabled(x)",
    `submit(h.button).children("Save").disabled(x)`,
    "submit(h.button.disabled(x))",
    `submit(h.button).attr("disabled", "")`,
    `submit(h.button).attrs({ disabled: "" })`
  ].map((button) => ({ code: drawn(button), errors: [{ messageId: "disabled" }] }))
})

const errors = "A.Errors(h)"
const submit = "submit(h.button)"
const status = "A.Status(h)"
const autoGen = "A.AutoGen(h)"

tester.run("errors-before-buttons", errorsBeforeButtons, {
  valid: [
    drawn(input("a"), errors, submit),
    drawn(errors, submit, status),
    drawn(errors, input("a"), submit),
    drawn(errors, autoGen, submit),
    drawn(submit, errors, submit),
    drawn(submit, errors, errors),
    drawn(errors, input("a")),
    page(`{ const errors = A.Errors(h); return root(h.form).children(${input("a")}, errors, submit(h.button)) }`),
    page(`{ const save = submit(h.button); return root(h.form).children(${input("a")}, A.Errors(h), save) }`),
    page(`{ const a = ${input("a")}; return root(h.form).children(a, A.Errors(h), submit(h.button)) }`),
    page(`{ const b = ${input("b")}; return root(h.form).children(A.Errors(h), ${input("a")}, b, submit(h.button)) }`)
  ],
  invalid: [
    { code: drawn(submit, errors), errors: [{ messageId: "misplaced" }] },
    { code: drawn(input("a"), submit, errors), errors: [{ messageId: "misplaced" }] },
    { code: drawn(input("a"), errors, input("b"), submit), errors: [{ messageId: "misplaced" }] },
    { code: drawn(input("a"), errors, autoGen, submit), errors: [{ messageId: "misplaced" }] }
  ]
})

const three = [input("a"), input("b"), input("c")]
const threeInputs = three.join(", ")
const bForm = "B.Form(h, { view: ({ root, submit }) => root(h.form).children(B.Errors(h), submit(h.button)) })"

tester.run("require-errors-on-large-form", requireErrorsOnLargeForm, {
  valid: [
    drawn(input("a"), input("b"), submit),
    drawn(...three, errors, submit),
    drawn(...three),
    drawn(...three, "fields(h)", submit),
    drawn(`A.AutoGen(h, { pick: ["a"] })`, submit),
    drawn("A.AutoGen(h, options)", submit),
    drawn(`A.AutoGen(h, { ...selection, labelMap: { email: "Contact" } })`, submit),
    `const Page = { view: (h) => {
      const errors = A.Errors(h)
      return A.Form(h, { view: ({ root, submit }) => root(h.form).children(${threeInputs}, errors, submit(h.button)) })
    } }`,
    `const Page = { view: (h) => {
      const errors = drawErrors(h)
      return A.Form(h, { view: ({ root, submit }) => root(h.form).children(${threeInputs}, errors, submit(h.button)) })
    } }`,
    `const { Form, Input, Errors: Summary } = form.make("A", S)
    const Page = { view: (h) => Form(h, { view: ({ root, submit }) => root(h.form).children(
      Input(h, "a"), Input(h, "b"), Input(h, "c"), Summary(h), submit(h.button)
    ) }) }`,
    // A form inside an object isn't checked, or its Errors would look missing here.
    `const { Form, Input } = forms.signup
    const Page = { view: (h) => Form(h, { view: ({ root, submit }) => root(h.form).children(
      Input(h, "a"), Input(h, "b"), Input(h, "c"), forms.signup.Errors(h), submit(h.button)
    ) }) }`,
    `const A = form.make("A", S)
    const { Errors } = A
    const Page = { view: (h) => A.Form(h, { view: ({ root, submit }) => root(h.form).children(
      ${threeInputs}, Errors(h), submit(h.button)
    ) }) }`
  ],
  invalid: [
    { code: drawn(...three, submit), errors: [{ messageId: "missing" }] },
    { code: drawn(autoGen, submit), errors: [{ messageId: "missing" }] },
    { code: drawn(`A.AutoGen(h, { omit: ["a"] })`, submit), errors: [{ messageId: "missing" }] },
    {
      code: `const Page = { view: (h) => h.div(A.Form(h, { view: ({ root, submit }) =>
        root(h.form).children(${threeInputs}, submit(h.button)) }), ${bForm}) }`,
      errors: [{ messageId: "missing", line: 1 }]
    }
  ]
})

const saving = `const A = form.make("A", S, { save })`
const keyed = (key: string, ...children: ReadonlyArray<string>) =>
  `A.Form(h, { key: "${key}", view: ({ root, submit }) => root(h.form).children(${children.join(", ")}) })`

tester.run("require-status-with-save", requireStatusWithSave, {
  valid: [
    page("root(h.form).children(submit(h.button), A.Status(h))", { before: saving }),
    page("root(h.form).children(submit(h.button))", { before: `const A = form.make("A", S)` }),
    page("root(h.form).children(submit(h.button))", {
      before: `const A = form.make("A", S, { ...defaults, save: undefined })`
    }),
    // The `A` of the function, not the one after it.
    `const pageOf = () => {
      const A = form.make("A", S)
      return { view: (h) => A.Form(h, { view: ({ root }) => root(h.form) }) }
    }
    ${saving}`,
    page("root(h.form).children(fields(h), submit(h.button))", { before: saving }),
    drawn(submit)
  ],
  invalid: [
    { code: page("root(h.form).children(submit(h.button))", { before: saving }), errors: [{ messageId: "missing" }] },
    {
      code: `const { Form } = form.make("A", S, { save: (value) => Save.make({ value }) })
      const Page = { view: (h) => Form(h, { view: ({ root }) => root(h.form) }) }`,
      errors: [{ messageId: "missing" }]
    },
    {
      code: `${saving}\nconst Page = { view: (h) => h.div(\n${keyed("one", submit, status)},\n${keyed("two", submit)}) }`,
      errors: [{ messageId: "missing", line: 4 }]
    },
    {
      // The helper is in the other form.
      code: `${saving}\nconst Page = { view: (h) => h.div(
        ${keyed("one", submit)},
        B.Form(h, { view: ({ root }) => { const all = fields(h); return root(h.form).children(all) } })
      ) }`,
      errors: [{ messageId: "missing", line: 3 }]
    }
  ]
})

it("the published config turns on every rule, at the level of the spec", () => {
  expect(Object.keys(config.rules)).toEqual(Object.keys(plugin.rules).map((rule) => `omega-form/${rule}`))
  expect(config.rules).toEqual({
    "omega-form/annotate-after-check": "error",
    "omega-form/branch-input-in-match": "error",
    "omega-form/errors-before-buttons": "warn",
    "omega-form/lazy-kit-in-renderer": "warn",
    "omega-form/no-blur-validation-everywhere": "warn",
    "omega-form/no-control-in-paragraph": "error",
    "omega-form/no-disabled-submit": "error",
    "omega-form/no-make-in-view": "error",
    "omega-form/no-placeholder": "warn",
    "omega-form/no-write-from-subscription": "warn",
    "omega-form/owned-attrs": "warn",
    "omega-form/renderer-complete": "error",
    "omega-form/require-add-with-rows": "warn",
    "omega-form/require-errors-on-large-form": "warn",
    "omega-form/require-root-part": "error",
    "omega-form/require-status-with-rows": "error",
    "omega-form/require-status-with-save": "error",
    "omega-form/wrapper-complete": "error"
  })
})
