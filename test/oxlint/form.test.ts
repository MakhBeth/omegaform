import { requireRootPart } from "../../src/oxlint/rules/require-root-part.ts"
import { page, tester } from "./tester.ts"

tester.run("require-root-part", requireRootPart, {
  valid: [
    page("root(h.form).children()"),
    page("box(h.form).children()", { parts: "{ root: box }" }),
    page("parts.root(h.form).children()", { parts: "parts" }),
    page("{ const { root } = parts; return root(h.form).children() }", { parts: "parts" }),
    page("h.div(fields(h))"),
    page("draw(parts)", { parts: "parts" }),
    page("frame(root)"),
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
