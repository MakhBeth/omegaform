import { describe } from "vitest"
import { annotateAfterCheck } from "../../src/oxlint/rules/annotate-after-check.ts"
import { noBlurValidationEverywhere } from "../../src/oxlint/rules/no-blur-validation-everywhere.ts"
import { noPlaceholder } from "../../src/oxlint/rules/no-placeholder.ts"
import { ownedAttrs } from "../../src/oxlint/rules/owned-attrs.ts"
import { drawn, input, tester } from "./tester.ts"

tester.run("annotate-after-check", annotateAfterCheck, {
  valid: [
    `Schema.String.check(c).annotate({ title: "T" })`,
    `Schema.String.annotate({ description: "D" }).check(c)`,
    `Schema.Array(Schema.String.annotate({ title: "T" })).check(c)`
  ],
  invalid: [
    {
      code: `Schema.String.annotate({ title: "T" }).check(c)`,
      errors: [{ messageId: "lost", data: { key: "title" } }]
    },
    {
      code: `Schema.String.annotate({ format: "email" }).check(c).check(d)`,
      errors: [{ messageId: "lost", data: { key: "format" } }]
    }
  ]
})

const onBlur = (path: string, value: string) => `A.Input(h, "${path}", { validateOnBlur: ${value} })`

tester.run("no-blur-validation-everywhere", noBlurValidationEverywhere, {
  valid: [
    drawn(onBlur("a", "true")),
    drawn(onBlur("a", "true"), input("b")),
    drawn(onBlur("a", "guide"), onBlur("b", "guide")),
    drawn(onBlur("a", "true"), onBlur("b", "true"), "fields(h)"),
    drawn(onBlur("a", "true"), onBlur("b", "true"), `A.AutoGen(h, { pick: ["c"] })`)
  ],
  invalid: [
    { code: drawn(onBlur("a", "true"), onBlur("b", "true")), errors: [{ messageId: "everywhere" }] }
  ]
})

const withAttrs = (attrs: string) => `A.Input(h, "a", { attrs: ${attrs} })`

tester.run("no-placeholder", noPlaceholder, {
  valid: [
    `A.Input(h, "a", { hint: "Like ABC-123" })`,
    withAttrs(`{ class: "x" }`),
    withAttrs("{ placeholder: undefined }"),
    `import * as Kit from "effect/ui/kit"\nKit.Input(h, "a", { attrs: { placeholder: "x" } })`,
    `Input(h, "a", { attrs: { placeholder: "x" } })`
  ],
  invalid: [
    { code: withAttrs(`{ placeholder: "x" }`), errors: [{ messageId: "placeholder" }] },
    { code: withAttrs(`{ "placeholder": "x" }`), errors: [{ messageId: "placeholder" }] },
    {
      code: `const { Form, Input: Field } = form.make("A", S)\nField(h, "a", { attrs: { placeholder: "x" } })`,
      errors: [{ messageId: "placeholder" }]
    },
    {
      code: `A.AutoGen(h, { draw: { a: (path) => A.Input(h, path, { attrs: { placeholder: "x" } }) } })`,
      errors: [{ messageId: "placeholder" }]
    }
  ]
})

const owned = [
  ["type", "type"],
  ["form", "form"],
  ["required", "required"],
  ["disabled", "disabled"],
  ["aria-required", "ariaRequired"],
  ["aria-invalid", "ariaInvalid"]
] as const

tester.run("owned-attrs", ownedAttrs, {
  valid: [
    withAttrs(`{ autocomplete: "email" }`),
    `A.Input(h, "a", { required: true })`,
    withAttrs("{ form: undefined }"),
    withAttrs("{ required: undefined }")
  ],
  invalid: [
    ...owned.map(([name, messageId]) => ({ code: withAttrs(`{ "${name}": "x" }`), errors: [{ messageId }] })),
    ...owned.flatMap(([name, messageId]) =>
      name === "form" || name === "required"
        ? []
        : [{ code: withAttrs(`{ "${name}": undefined }`), errors: [{ messageId }] }]
    ),
    {
      code: withAttrs(`{ type: "url", disabled: "" }`),
      errors: [{ messageId: "type" }, { messageId: "disabled" }]
    }
  ]
})

// It took 12 seconds when every call looked for its declaration.
describe("a long file without forms", { timeout: 2000 }, () => {
  const line = "it('one', () => { const { value, other } = run(1); const r = other(1); expect(value(r)).toEqual({}) })"
  tester.run("owned-attrs", ownedAttrs, { valid: [{ name: "1,000 lines", code: `${line}\n`.repeat(1000) }], invalid: [] })
})
