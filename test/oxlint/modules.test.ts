/** The same rules, on forms from the small modules. */
import { branchInputInMatch } from "../../src/oxlint/rules/branch-input-in-match.ts"
import { errorsBeforeButtons } from "../../src/oxlint/rules/errors-before-buttons.ts"
import { lazyKitInRenderer } from "../../src/oxlint/rules/lazy-kit-in-renderer.ts"
import { noBlurValidationEverywhere } from "../../src/oxlint/rules/no-blur-validation-everywhere.ts"
import { noControlInParagraph } from "../../src/oxlint/rules/no-control-in-paragraph.ts"
import { noDisabledSubmit } from "../../src/oxlint/rules/no-disabled-submit.ts"
import { noMakeInView } from "../../src/oxlint/rules/no-make-in-view.ts"
import { noPlaceholder } from "../../src/oxlint/rules/no-placeholder.ts"
import { noWriteFromSubscription } from "../../src/oxlint/rules/no-write-from-subscription.ts"
import { ownedAttrs } from "../../src/oxlint/rules/owned-attrs.ts"
import { rendererComplete } from "../../src/oxlint/rules/renderer-complete.ts"
import { requireAddWithRows } from "../../src/oxlint/rules/require-add-with-rows.ts"
import { requireErrorsOnLargeForm } from "../../src/oxlint/rules/require-errors-on-large-form.ts"
import { requireRootPart } from "../../src/oxlint/rules/require-root-part.ts"
import { requireStatusWithRows } from "../../src/oxlint/rules/require-status-with-rows.ts"
import { requireStatusWithSave } from "../../src/oxlint/rules/require-status-with-save.ts"
import { wrapperComplete } from "../../src/oxlint/rules/wrapper-complete.ts"
import { tester } from "./tester.ts"

const modules = ["AutoGen", "Feedback", "Field", "Form", "Input", "Messages", "Rows"]
  .map((name) => `import * as ${name} from "@omega-effect/form/${name}"`)
  .join("\n")

const made = `const A = Form.make("A", S).pipe(Form.withMessages(Messages.english))`
const saving = `const A = Form.make("A", S).pipe(Form.withMessages(Messages.english), Form.withSave(save))`

interface Around {
  /** The top of the module. */
  readonly top?: string
  readonly parts?: string
}

const code = (top: string, rest = "") => `${modules}\n${top}\n${rest}`

const page = (body: string, { parts = "{ root, submit }", top = made }: Around = {}) =>
  code(top, `const Page = { view: (h) => A(h, { view: (${parts}) => ${body} }) }`)

const drawn = (children: ReadonlyArray<string>, around?: Around) =>
  page(`root(h.form).children(${children.join(", ")})`, around)

const inView = (children: ReadonlyArray<string>, top = made) =>
  page(`form.root(h.form).children(${children.join(", ")})`, { parts: "form", top })

const input = (path: string) => `Input.text(A, "${path}")`
const errors = "Feedback.errors(A)"
const status = "Feedback.status(A)"
const submit = "submit(h.button)"
const three = [input("a"), input("b"), input("c")]
const imported = `import { A } from "./form.ts"`

tester.run("require-root-part", requireRootPart, {
  valid: [
    page("root(h.form).children()"),
    page("form.root(h.form).children()", { parts: "form" }),
    page("draw(form)", { parts: "form" }),
    page("h.div(fields(h))"),
    page("h.div()", { top: imported }),
    code("", "const Page = { view: (h) => Language(h, { view: ({ choose }) => choose(h.button) }) }"),
    `import { Dialog } from "effect/ui/kit"\n${code("", "Dialog(h, { view: ({ submit }) => h.div(submit) })")}`
  ],
  invalid: [
    { code: page("h.div()"), errors: [{ messageId: "missing" }] },
    { code: page(`h.div(${input("a")})`), errors: [{ messageId: "missing" }] },
    { code: page("h.div(submit(h.button))", { top: imported }), errors: [{ messageId: "missing" }] },
    { code: page("h.div(form.submit(h.button))", { top: imported, parts: "form" }), errors: [{ messageId: "missing" }] },
    { code: page("h.div(Rows.make(form, 'people').add(h.button))", { parts: "form" }), errors: [{ messageId: "missing" }] },
    {
      code: `import { make } from "@omega-effect/form/Form"
      const A = make("A", S)
      const Page = { view: (h) => A(h, { view: () => h.div() }) }`,
      errors: [{ messageId: "missing" }]
    }
  ]
})

tester.run("no-make-in-view", noMakeInView, {
  valid: [
    code(made),
    code(`const B = A.pipe(Form.withIds(idOf))`),
    code("const pageOf = (idOf) => { const B = A.pipe(Form.withIds(idOf)); return { view: (h) => B(h, {}) } }"),
    drawn([`Field.make("name", options)(A).id`, `Rows.make("people", options)(A).add(h.button)`])
  ],
  invalid: [
    { code: drawn([`Form.make("B", S)(h, {})`]), errors: [{ messageId: "inView" }] },
    { code: drawn([`Form.make("B", S).pipe(Form.withMessages(m))(h, {})`]), errors: [{ messageId: "inView" }] },
    {
      code: code(made, "const Page = { view: (h) => A.pipe(Form.withIds(idOf))(h, {}) }"),
      errors: [{ messageId: "changed", data: { name: "Form.withIds" } }]
    },
    {
      code: code(made, "const Page = { view: (h) => Form.withSave(A, save)(h, {}) }"),
      errors: [{ messageId: "changed", data: { name: "Form.withSave" } }]
    }
  ]
})

tester.run("no-disabled-submit", noDisabledSubmit, {
  valid: [drawn([`submit(h.button).children("Save")`])],
  invalid: [
    { code: drawn(["submit(h.button).disabled(x)"]), errors: [{ messageId: "disabled" }] },
    { code: inView(["form.submit(h.button.disabled(x))"]), errors: [{ messageId: "disabled" }] }
  ]
})

tester.run("errors-before-buttons", errorsBeforeButtons, {
  valid: [
    drawn([input("a"), errors, submit]),
    drawn([errors, input("a"), submit, status]),
    inView([`Input.text(form, "a")`, "Feedback.errors(form)", "form.submit(h.button)"]),
    // The other form of the page.
    page(`root(h.form).children(${input("a")}, submit(h.button), Feedback.errors(B))`)
  ],
  invalid: [
    {
      code: drawn([input("a"), submit, errors]),
      errors: [{ messageId: "misplaced", data: { errors: "Feedback.errors(A)" } }]
    },
    {
      code: inView([`Input.text(form, "a")`, "form.submit(h.button)", "Feedback.errors(form)"]),
      errors: [{ messageId: "misplaced" }]
    },
    { code: drawn([input("a"), errors, `Input.branch(A, "b")`, submit]), errors: [{ messageId: "misplaced" }] },
    { code: drawn([input("a"), errors, "AutoGen.fields(A)", submit]), errors: [{ messageId: "misplaced" }] },
    {
      code: drawn([`text("a")`, errors, `text("b")`, submit], { top: `${made}\nconst text = Input.text(A)` }),
      errors: [{ messageId: "misplaced" }]
    }
  ]
})

const bound = `${made}
const text = Input.text(A, { validateOnBlur: true })
const required = Input.withDefaults(text, { required: true })
const piped = Input.text(A).pipe(Input.withDefaults({ required: true }))
const wide = Input.withDefaults(Input.text, { attrs: { class: "wide" } })
const email = Input.email("email")
const rating = Input.make((h, field) => field.wrap(field.control(h.input)))
const Own = /* @__PURE__ */ AutoGen.withInputs({ text: wide })
const { fields } = Own`

const large = (...children: ReadonlyArray<string>) => ({
  code: drawn([...children, submit], { top: bound }),
  errors: [{ messageId: "missing", data: { errors: "Feedback.errors(A)" } }]
})

tester.run("require-errors-on-large-form", requireErrorsOnLargeForm, {
  valid: [
    drawn([input("a"), input("b"), submit]),
    drawn([...three, errors, submit]),
    drawn([...three, "summary(form)", submit], { parts: "{ root, submit, ...form }" }),
    drawn([...three, "summary(A)", submit]),
    drawn([`AutoGen.fields(A, { pick: ["a"] })`, submit]),
    drawn([input("a"), input("b"), `Field.tag(A, "c")`, submit]),
    drawn([input("a"), input("b"), `Input.text(B, "c")`, submit]),
    drawn([input("a"), input("b"), "text", submit], { top: bound }),
    `${drawn(["fields(A)", submit], { top: `${made}\nconst fields = (form) => [${three.join(", ")}, ${errors}]` })}`,
    // Of two forms on a page, one inside the other's view.
    `${modules}\nconst Page = { view: (h) => A(h, { view: ({ root, submit }) => root(h.form).children(
      ${input("a")}, ${input("b")},
      B(h, { view: ({ root, submit }) => root(h.form).children(Input.text(B, "c"), submit(h.button)) }),
      submit(h.button)
    ) }) }`
  ],
  invalid: [
    { code: drawn([...three, submit]), errors: [{ messageId: "missing" }] },
    { code: drawn([...three, submit], { top: imported }), errors: [{ messageId: "missing" }] },
    { code: inView(["a", "b", "c"].map((path) => `Input.text(form, "${path}")`).concat("form.submit(h.button)")), errors: [{ messageId: "missing" }] },
    large(`text("a")`, `required("b")`, `piped("c")`),
    large(`wide(A, "a")`, `wide(A)("b")`, `wide("c")(A)`),
    large("email(A)", `rating(A, "score")`, `Input.branch(A, "pet")`),
    large("AutoGen.fields(A)"),
    large("Own.fields(A)"),
    large("fields(A, { omit: ['a'] })"),
    // Inputs of another file.
    large(`stars(A, "a")`, `Own.stars(A, "b", { max: 5 })`, `text("c")`),
    {
      code: drawn(["name", `text("b")`, `text("c")`, submit], { top: `${bound}\nconst name = text("a")` }),
      errors: [{ messageId: "missing" }]
    }
  ]
})

tester.run("require-status-with-save", requireStatusWithSave, {
  valid: [
    drawn([submit]),
    drawn([submit], { top: imported }),
    drawn([submit, status], { top: saving }),
    inView(["form.submit(h.button)", "Feedback.status(form)"], saving),
    drawn(["buttons(h)"], { top: saving })
  ],
  invalid: [
    {
      code: drawn([submit], { top: saving }),
      errors: [{ messageId: "missing", data: { status: "Feedback.status(A)" } }]
    },
    {
      code: drawn([submit], { top: `const Base = Form.make("A", S)\nconst A = Form.withSave(Base, save)` }),
      errors: [{ messageId: "missing" }]
    },
    {
      code: drawn([submit], {
        top: `const Base = Form.make("A", S).pipe(Form.withSave(save))\nconst A = Base.pipe(Form.withIds(idOf))`
      }),
      errors: [{ messageId: "missing" }]
    },
    {
      code: `${drawn([submit], { top: saving })}\nconst Other = { view: (h) => A(h, { view: ({ root }) =>
        root(h.form).children(${status}) }) }`,
      errors: [{ messageId: "missing" }]
    }
  ]
})

const people = (children: ReadonlyArray<string>, list = `Rows.make(form, "people")`) =>
  page(`{ const people = ${list}; return form.root(h.form).children(${children.join(", ")}) }`, { parts: "form" })
const row = "people.rows.map((p) => p.root(h.div))"
const removable = "people.rows.map((p) => p.remove(h.button))"

tester.run("require-status-with-rows", requireStatusWithRows, {
  valid: [people([row]), people([removable, "Feedback.status(form)"]), people(["people.rows.map((p) => drawRow(p))"])],
  invalid: [
    {
      code: people([removable]),
      errors: [{ messageId: "missing", data: { status: "Feedback.status(A)" } }]
    },
    { code: people([removable], `Rows.make("people")(A)`), errors: [{ messageId: "missing" }] },
    { code: drawn([`Rows.make(A, "people").rows.map((p) => p.remove(h.button))`]), errors: [{ messageId: "missing" }] }
  ]
})

tester.run("require-add-with-rows", requireAddWithRows, {
  valid: [people([row, "people.add(h.button)"]), people(["people.error(h.p)"]), people([row, "drawAdd(h, people)"])],
  invalid: [
    { code: people([row]), errors: [{ messageId: "missing", data: { list: "people" } }] },
    { code: people([row, `Rows.make(form, "pets").add(h.button)`]), errors: [{ messageId: "missing" }] }
  ]
})

tester.run("branch-input-in-match", branchInputInMatch, {
  valid: [
    drawn([`Input.branch(A, "pet")`, `Input.text(A, "pet.name")`]),
    drawn([`Match.value(tag).pipe(Match.tag("Full", () => ${input("home.street")}), Match.orElse(() => ${input("home")}))`])
  ],
  invalid: [
    {
      code: drawn([input("home"), input("home.street")]),
      errors: [{ messageId: "outside" }, { messageId: "outside" }]
    }
  ]
})

tester.run("no-blur-validation-everywhere", noBlurValidationEverywhere, {
  valid: [
    drawn([`text("a")`, `text("b", { validateOnBlur: false })`], { top: bound }),
    drawn([`text("a")`, input("b")], { top: bound })
  ],
  invalid: [
    { code: drawn([`text("a")`, `required("b")`], { top: bound }), errors: [{ messageId: "everywhere" }] },
    {
      code: drawn(["a", "b"].map((path) => `Input.text(A, "${path}", { validateOnBlur: true })`)),
      errors: [{ messageId: "everywhere" }]
    }
  ]
})

tester.run("no-placeholder", noPlaceholder, {
  valid: [
    drawn([`Input.text(A, "a", { hint: "Like ABC-123" })`]),
    code("", `draw(A, "a", { attrs: { placeholder: "x" } })`)
  ],
  invalid: [
    ...[
      `Input.text(A, "a", { attrs: { placeholder: "x" } })`,
      `Input.text(A, { attrs: { placeholder: "x" } })`,
      `Input.withDefaults(Input.text, { attrs: { placeholder: "x" } })`,
      `Input.text(A).pipe(Input.withDefaults({ attrs: { placeholder: "x" } }))`,
      `Input.text(A)("a", { attrs: { placeholder: "x" } })`
    ].map((text) => ({ code: code(made, text), errors: [{ messageId: "placeholder" }] })),
    {
      code: `import { text } from "@omega-effect/form/Input"\ntext(A, "a", { attrs: { placeholder: "x" } })`,
      errors: [{ messageId: "placeholder" }]
    }
  ]
})

tester.run("owned-attrs", ownedAttrs, {
  valid: [code("", `Input.text(A, "a", { attrs: { autocomplete: "email" } })`)],
  invalid: [
    { code: code("", `Input.text(A, "a", { attrs: { type: "url" } })`), errors: [{ messageId: "type" }] }
  ]
})

tester.run("renderer-complete", rendererComplete, {
  valid: [
    code("", "const stars = Input.make((h, field) => field.wrap(field.control(h.input)))"),
    code("", "const list = Rows.make((h, field) => h.div())"),
    code("", "const italian = Messages.make((h, field) => h.div())")
  ],
  invalid: [
    {
      code: code("", "const stars = Input.make((h, field) => field.wrap(h.input))"),
      errors: [{ messageId: "incomplete", data: { missing: "`control`" } }]
    }
  ]
})

tester.run("lazy-kit-in-renderer", lazyKitInRenderer, {
  valid: [code("", `import { Select } from "effect/ui/kit"\nconst text = Input.text(A)`)],
  invalid: [
    {
      code: code("", `import { Select } from "effect/ui/kit"\nconst own = Input.make((h, field) => field.wrap(Select(h, {})))`),
      errors: [{ messageId: "eager" }]
    }
  ]
})

tester.run("wrapper-complete", wrapperComplete, {
  valid: [code("", "const B = A.pipe(Form.withWrapper((h, field, control) => draw(h, field, control)))")],
  invalid: [
    { code: code("", "const B = A.pipe(Form.withWrapper((h, field) => h.div(field.label)))"), errors: [{ messageId: "incomplete" }] },
    { code: code("", "const B = Form.withWrapper(A, (h, field) => h.div(field.label))"), errors: [{ messageId: "incomplete" }] }
  ]
})

tester.run("no-control-in-paragraph", noControlInParagraph, {
  valid: [code("", "const B = A.pipe(Form.withWrapper((h, field, control) => h.div(control)))")],
  invalid: [
    { code: code("", "const B = A.pipe(Form.withWrapper((h, field, control) => h.p(control)))"), errors: [{ messageId: "paragraph" }] }
  ]
})

tester.run("no-write-from-subscription", noWriteFromSubscription, {
  valid: [],
  invalid: [
    {
      code: code("", `Html.component(page).make({
        subscriptions: () => prices.pipe(Stream.map((price) => Message.Changed({ price }))),
        update: { Changed: ($, { price }) => $.send(A, Form.write(A, "price", price)) }
      })`),
      errors: [{ messageId: "live" }]
    }
  ]
})
