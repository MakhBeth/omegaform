# Oxlint Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@omega-effect/form/oxlint` reports 16 mistakes that compile but hurt people who fill in the form, and one `extends` line turns them on.

**Architecture:** each rule is a file in `src/oxlint/rules`, with a `create` that visits `CallExpression`. The rules about a view share one pure function, `formAt`, that recognizes a form and answers what it draws. `oxlint.json`, in the root of the package, loads the plugin and sets the levels.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1, oxlint and `@oxlint/plugins` 1.97.0, Vitest 5.1.2.

**Spec:** [2026-12-25-oxlint-plugin-design.md](../specs/2026-12-25-oxlint-plugin-design.md). Read it first. What each rule reports, its level and the exact text of its message are in its tables, and aren't repeated here.

## Global Constraints

- No new runtime dependency. `@oxlint/plugins` is imported with `import type` only, and the `.d.ts` of `src/oxlint/index.ts` doesn't name it.
- `src/oxlint` imports nothing from `src/core` or `src/ui`.
- No mutations: no reassigned `let`, `push`, `++`, `||=`, or `for` that accumulates. `Array` and `Option` from `effect` instead.
- Few comments: only the non-obvious why, one line, and the `SAFETY` ones the lint asks for.
- Plugin name `omega-form`: a rule is written `omega-form/require-root-part`.
- Every rule has `messageId`s. The tests check the id, plus `data` where the message has `{{…}}`.
- No false alarm on `stories`. If a rule reports one, fix the story when the rule is right, otherwise narrow the rule and add the case to its `valid` tests.
- Every task ends with `pnpm verify` green, which includes `pnpm lint:anti-slop`, and a commit. If it fails, the next task doesn't start. Commits go without attribution lines.

## Review Focus

Code that people write and the stories don't show. Each line has its test in the task named.

- Destructured and renamed: `const { Form, Errors: Summary } = …` and `({ submit: send }) => …` work like the plain names (Task 1).
- Two forms on one page, or the same form twice with two keys: what one draws doesn't silence a rule on the other (Task 2).
- `Form` from `effect/ui/kit`, by name or as `Kit.Form`: never checked (Task 1).
- A view that calls `fields(h)`: no rule says that something is missing (Tasks 1, 2 and 4).
- Paths of rows, `` `${person.path}.address` `` and `` `${person.path}.address.street` ``: compared like the plain ones (Task 4).

## Files

| File | Responsibility |
| --- | --- |
| `src/oxlint/index.ts` | The plugin: its name and its rules |
| `src/oxlint/ast.ts` | Pure helpers on the syntax tree |
| `src/oxlint/form.ts` | `formAt`: what a form is and what it draws |
| `src/oxlint/rules/<rule>.ts` | One rule each |
| `test/oxlint/tester.ts` | `RuleTester` set up for Vitest |
| `test/oxlint/{form,field,rows,renderer}.test.ts` | The tests, by the four groups of the spec |
| `oxlint.json` | The published config |
| `.oxlintrc.forms.json` | The published config applied to our stories |
| `stories/linting/*.mdx` | The docs |

---

### Task 1: The plugin, from the source to an installed package

One rule, `require-root-part`, all the way through.

**Files:**
- Create: `src/oxlint/index.ts`, `src/oxlint/ast.ts`, `src/oxlint/form.ts`, `src/oxlint/rules/require-root-part.ts`, `test/oxlint/tester.ts`, `test/oxlint/form.test.ts`, `oxlint.json`, `.oxlintrc.forms.json`, `test/consumer/.oxlintrc.json`, `test/consumer/lint/bad.ts`
- Modify: `package.json`, `test/consumer/package.json`, `scripts/verify-package.sh`

**Interfaces:**

```ts
// ast.ts. `ESTree` comes from "@oxlint/plugins"
type Node = ESTree.Node
export const descendants: (node: Node) => ReadonlyArray<Node>            // the node itself first; skips `parent`
export const ancestors: (node: Node, stop?: Node) => ReadonlyArray<Node> // nearest first, `stop` excluded
export const callsIn: (node: Node) => ReadonlyArray<ESTree.CallExpression>
export const calledName: (call: ESTree.CallExpression) => string | undefined  // `A.Form(…)` and `Form(…)` → "Form"
export const calledOn: (call: ESTree.CallExpression) => string | undefined    // `A.Form(…)` → "A", `Form(…)` → undefined
export const property: (node: Node | undefined, key: string) => Node | undefined // value in an object literal, quoted keys too
export const isFunction: (node: Node | undefined) => node is ESTree.ArrowFunctionExpression | ESTree.Function
/** Local names imported from `effect` or `effect/…`. */
export const effectImports: (node: Node) => ReadonlyArray<string>

// form.ts
export interface DrawnForm {
  readonly call: ESTree.CallExpression
  readonly view: ESTree.ArrowFunctionExpression | ESTree.Function
  readonly owner: string | undefined
  /** Calls of a component of this form, in source order, without the ones inside the view of another form. */
  readonly drawn: (component: "Input" | "AutoGen" | "Errors" | "Status") => ReadonlyArray<ESTree.CallExpression>
  /** Calls of a part of the view, in source order. */
  readonly part: (name: "root" | "submit" | "array") => ReadonlyArray<ESTree.CallExpression>
  /** The first parameter of each inline function given to a method of `rows`, such as `people.rows.map`. */
  readonly rows: ReadonlyArray<ESTree.ParamPattern>
  /** The `make` of this form, when it is in this file. */
  readonly made: ESTree.CallExpression | undefined
  /** A helper gets `h` or all the parts: it may draw anything. */
  readonly hasUnseenHelper: boolean
}
export const formAt: (call: ESTree.CallExpression) => DrawnForm | undefined
/** `A.Input(…)`, `Input(…)` or `Field(…)` after `const { Input: Field } = form.make(…)`, inside a form or not. */
export const isInput: (call: ESTree.CallExpression) => boolean
/** A rule that looks at each form of the file. */
export const formVisitor: (check: (form: DrawnForm) => void) => { CallExpression: (call: ESTree.CallExpression) => void }

// index.ts, annotated so that the published types stay free of @oxlint/plugins
const plugin: { readonly meta: { readonly name: string }; readonly rules: Readonly<Record<string, object>> }
export default plugin

// test/oxlint/tester.ts
export const tester: RuleTester // from "oxlint/plugins-dev", with `describe` and `it` of Vitest and `lang: "ts"`
/** A page with one form, `A`, whose view returns `body`. */
export const page: (body: string, options?: { readonly parts?: string; readonly before?: string }) => string
```

`page("root(h.form)")` gives the code below. `parts` replaces `{ root, submit, array, tag }`, and `before` goes first in the file.

```ts
const Page = { view: (h) => A.Form(h, { view: ({ root, submit, array, tag }) => root(h.form) }) }
```

- [ ] **Step 1: Branch.** `git switch -c feat/oxlint-plugin` from `chore/anti-slop-in-verify`, or from `main` once that branch is merged. The spec and this plan are already committed there.

- [ ] **Step 2: Write the failing tests** in `test/oxlint/form.test.ts`, for `require-root-part`:

```ts
valid: [
  page("root(h.form).children()"),
  page("box(h.form).children()", { parts: "{ root: box }" }),
  page("parts.root(h.form).children()", { parts: "parts" }),
  page("h.div(fields(h))"),
  page("draw(parts)", { parts: "parts" }),
  `import { Form } from "effect/ui/kit"\nForm(h, { view: () => h.div() })`,
  `import * as Kit from "effect/ui/kit"\nKit.Form(h, { view: () => h.div() })`,
  "A.Form(h, { view: drawView })"
],
invalid: [
  { code: page("h.div()"), errors: [{ messageId: "missing" }] },
  { code: page("h.div(Stars(h, {}))"), errors: [{ messageId: "missing" }] },
  { code: "const { Form } = form.make('A', S)\nForm(h, { view() { return h.div() } })", errors: [{ messageId: "missing" }] }
]
```

- [ ] **Step 3:** `pnpm exec vitest run --project node test/oxlint`. Expected: FAIL, the rule doesn't exist.

- [ ] **Step 4: Write** `ast.ts`, `form.ts`, the rule and `index.ts`. `drawn` resolves a renamed component through the object pattern that declares `Form` in the file. `part` handles a renamed part and a view with a plain parameter.

- [ ] **Step 5:** same command. Expected: PASS.

- [ ] **Step 6: Publish it.** In `package.json`:
  - `exports["./oxlint"]`: `./src/oxlint/index.ts`
  - `publishConfig.exports["./oxlint"]`: `types` `./dist/package/oxlint/index.d.ts`, `default` `./dist/package/oxlint/index.js`
  - `files`: add `oxlint.json`
  - `lint:forms`: `oxlint -c .oxlintrc.forms.json --deny-warnings stories`
  - `lint`: append `&& pnpm lint:forms`

```json
// oxlint.json
{ "jsPlugins": ["@omega-effect/form/oxlint"], "rules": { "omega-form/require-root-part": "error" } }
// .oxlintrc.forms.json
{ "extends": ["./oxlint.json"], "categories": { "correctness": "off" } }
```

- [ ] **Step 7: Try the installed package.** `test/consumer` gets `oxlint` 1.97.0 in `devDependencies` and the `.oxlintrc.json` of the spec's one line. `lint/bad.ts` is a form without `root`, outside the `include` of its `tsconfig.json`. In `verify-package.sh`, after `tsc`:

```bash
./node_modules/.bin/oxlint --deny-warnings page.ts
if ./node_modules/.bin/oxlint lint/bad.ts > lint.txt; then echo "oxlint accepted lint/bad.ts"; exit 1; fi
grep -q "omega-form(require-root-part)" lint.txt
```

- [ ] **Step 8:** `pnpm verify && pnpm verify:package`. Expected: both pass, and `grep -r "@oxlint/plugins" dist/package/oxlint/index.d.ts` finds nothing.

- [ ] **Step 9: Commit** `feat(oxlint): add the plugin, with require-root-part`.

### Task 2: The other rules on the form

**Files:**
- Create: `src/oxlint/rules/{no-make-in-view,no-disabled-submit,errors-before-buttons,require-errors-on-large-form,require-status-with-save}.ts`
- Modify: `src/oxlint/index.ts`, `oxlint.json`, `test/oxlint/form.test.ts`

**Interfaces:** consumes `formVisitor`, `DrawnForm`, `ast.ts`, `tester` and `page` of Task 1.

- [ ] **Step 1: Write the failing tests.** `I("a")` stands for `A.Input(h, "a")`.

| Rule | Valid | Invalid |
| --- | --- | --- |
| `no-make-in-view` | `const A = form.make("A", S)` at the top; the same inside `const pageOf = (name) => …`; `Save.make({ signup })` in a view; `Command.make("x", {})` in a view, with `Command` imported from `effect/ui`; `Arr.make("Free", "Pro")` in a view, with `import { Array as Arr } from "effect"` | `form.make("A", S)` inside `view: (h) => …`; inside `(h, f) => …` |
| `no-disabled-submit` | `submit(h.button).children("Save")`; `h.button.disabled(true)` elsewhere in the view | `submit(h.button).disabled(x)`; `submit(h.button).children("Save").disabled(x)`; `submit(h.button.disabled(x))`; `submit(h.button).attr("disabled", "")`; `submit(h.button).attrs({ disabled: "" })` |
| `errors-before-buttons` | `I("a")`, `Errors`, `submit`; `Errors`, `submit`, `Status`; two `submit`; no `submit`; `const errors = A.Errors(h)` above `root(…).children(I("a"), errors, submit(h.button))` | `submit`, `Errors`; `Errors`, `I("a")`, `submit`; `Errors`, `AutoGen`, `submit` |
| `require-errors-on-large-form` | 2 inputs; 3 inputs and `Errors`; 3 inputs without `submit`; 3 inputs and `fields(h)`; `AutoGen(h, { pick: ["a"] })`; `const errors = A.Errors(h)` above the form; `const { Form, Input, Errors: Summary } = …` with `Summary(h)` | 3 inputs and `submit`; `AutoGen(h)` and `submit`; 3 inputs of `A` next to a form `B` that has `B.Errors(h)`: one report, on `A` |
| `require-status-with-save` | `save` and `Status`; no `save`; `save` and `fields(h)`; no `make` in the file | `const A = form.make("A", S, { save })` without `Status`; the same with `const { Form } = form.make(…)`; `h.div(A.Form(h, { key: "one", … }), A.Form(h, { key: "two", … }))` with `A.Status(h)` only in the first: one report, on the second |

- [ ] **Step 2:** `pnpm exec vitest run --project node test/oxlint/form.test.ts`. Expected: FAIL on the 5 new rules.
- [ ] **Step 3: Write the rules,** and add them to `index.ts` and `oxlint.json`. Order is by `range[0]`. A call is kept in a variable when a `VariableDeclarator` is among its ancestors, up to the view or the outermost function.
- [ ] **Step 4:** same command, then `pnpm lint:forms`. Expected: PASS, and nothing on the stories.
- [ ] **Step 5:** `pnpm verify`, commit `feat(oxlint): add the rules on the form`.

### Task 3: Fields and schemas

**Files:**
- Create: `src/oxlint/rules/{annotate-after-check,no-blur-validation-everywhere,no-placeholder,owned-attrs}.ts`, `test/oxlint/field.test.ts`
- Modify: `src/oxlint/index.ts`, `oxlint.json`

**Interfaces:** consumes the same as Task 2. `no-placeholder` and `owned-attrs` look at every call that `isInput` accepts, also outside a form: `draw: { notes: (path) => A.Input(h, path, …) }`.

- [ ] **Step 1: Write the failing tests.**

| Rule | Valid | Invalid |
| --- | --- | --- |
| `annotate-after-check` | `Schema.String.check(c).annotate({ title: "T" })`; `Schema.String.annotate({ description: "D" }).check(c)`; `Schema.Array(Schema.String.annotate({ title: "T" })).check(c)` | `Schema.String.annotate({ title: "T" }).check(c)`, data `{ key: "title" }`; `Schema.String.annotate({ format: "email" }).check(c).check(d)`: one report, data `{ key: "format" }` |
| `no-blur-validation-everywhere` | one input with it; two inputs, one with it; `validateOnBlur: guide` on both | two inputs, both `validateOnBlur: true` |
| `no-placeholder` | `{ hint: "…" }`; `attrs: { class: "x" }`; `attrs: { placeholder: undefined }` | `attrs: { placeholder: "x" }`; `attrs: { "placeholder": "x" }`; `Field(h, "a", { attrs: { placeholder: "x" } })` after `const { Form, Input: Field } = form.make("A", S)` |
| `owned-attrs` | `attrs: { autocomplete: "email" }`; `{ required: true }` as an option; `attrs: { form: undefined }`; `attrs: { required: undefined }` | each of the 6 attributes, with its own `messageId`: `type`, `form`, `required`, `disabled`, `ariaRequired`, `ariaInvalid`; `undefined` for `type`, `disabled`, `aria-required` and `aria-invalid`; two in one `attrs` give two reports |

- [ ] **Step 2:** `pnpm exec vitest run --project node test/oxlint/field.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the rules,** and add them to `index.ts` and `oxlint.json`. The report is on the attribute, or on the `.annotate` call.
- [ ] **Step 4:** same command, then `pnpm lint:forms`. Expected: PASS, and nothing on the stories.
- [ ] **Step 5:** `pnpm verify`, commit `feat(oxlint): add the rules on fields and schemas`.

### Task 4: Rows and unions

**Files:**
- Create: `src/oxlint/rules/{require-status-with-rows,require-add-with-rows,branch-input-in-match}.ts`, `test/oxlint/rows.test.ts`
- Modify: `src/oxlint/index.ts`, `oxlint.json`

**Interfaces:** consumes the same as Task 2, with `DrawnForm.rows`.

- [ ] **Step 1: Write the failing tests.** In the lists, `const people = array("people")` comes first in the view.

| Rule | Valid | Invalid |
| --- | --- | --- |
| `require-status-with-rows` | `remove` and `Status`; rows without `remove`; `people.rows` drawn next to `Arr.remove(values.tags, 0)`; `remove` and `fields(h)` | `people.rows.map((p) => p.remove(h.button))` without `Status`; `people.rows.map(({ remove }) => remove(h.button))`; a row of a list in a list |
| `require-add-with-rows` | `people.rows` and `people.add`; `people.rows` and `drawAdd(people)`; `const { rows, add } = array("people")`; only `people.error` | `people.rows` alone, data `{ list: "people" }`; `const { rows } = array("people")`; `array("people").rows.map(…)`, both with data `{ list: "array(\"people\")" }` |
| `branch-input-in-match` | the two inputs in two `Match.tag`; in a ternary; after `&&`; in an `if`; `address` alone; `address` and `addressee`; the same paths on two forms; `` `${row.path}.address` `` in `people.rows.map((row) => …)` and `` `${row.path}.address.street` `` in `companies.rows.map((row) => …)` | both outside: two reports, the first with data `{ path: "address", other: "address.street" }`; one in `Match.tag` and one outside: one report; `` `${p.path}.address` `` and `` `${p.path}.address.street` `` outside, in the same `rows.map`: two reports |

- [ ] **Step 2:** `pnpm exec vitest run --project node test/oxlint/rows.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the rules,** and add them to `index.ts` and `oxlint.json`. A path is the text of a string or of a template, with its `${…}` as written. Two templates are compared only when the names in `${…}` are parameters of the same function. Any other expression is skipped.
- [ ] **Step 4:** same command, then `pnpm lint:forms`. Expected: PASS, and nothing on the stories.
- [ ] **Step 5:** `pnpm verify`, commit `feat(oxlint): add the rules on rows and unions`.

### Task 5: Wrappers and renderers

**Files:**
- Create: `src/oxlint/uses.ts`, `src/oxlint/rules/{wrapper-complete,no-control-in-paragraph,renderer-complete}.ts`, `test/oxlint/renderer.test.ts`
- Modify: `src/oxlint/index.ts`, `oxlint.json`

**Interfaces:** consumes `ast.ts`, `tester`. Produces:

```ts
// uses.ts
/** The names read from a parameter, `({ label }) => label` or `(f) => f.label`. `undefined` when it is given whole to something else. */
export const namesUsed: (fn: ESTree.ArrowFunctionExpression | ESTree.Function, index: number) => ReadonlySet<string> | undefined
```

- [ ] **Step 1: Write the failing tests.** `full` is the wrapper of `stories/customization/wrapper.ts`.

| Rule | Valid | Invalid |
| --- | --- | --- |
| `wrapper-complete` | `full`; the same body with `(h, f, control)` and `f.label`; `(h, f, control) => draw(h, f, control)`; `App.init({ wrapper: shared })` | `full` without the tip, data `{ missing: "`tip`, `tipId`" }`; `full` with `hint` destructured and never used, data `{ missing: "`hint`" }`; `full` without `control`, data `{ missing: "the control" }` |
| `no-control-in-paragraph` | `h.div(control)`; `h.div(h.p(hint), control)` | `h.p(control)`; `h.p.class("x").children(control)`; `h.p(h.span(control))` |
| `renderer-complete` | `f.wrap(f.control(h.input))`; `f.wrap(Stars(h, { props: { attrs: f.attrs } }))`; `(h, { wrap, control }) => wrap(control(h.input))`; `draw(h, f)`; no `wrap`, with `f.control`, `f.label`, `f.id`, `f.hintId`, `f.errorId`, `f.tipId` | `f.wrap(h.input)`, data `{ missing: "`control`" }`; `h.div(f.control(h.input))`, data `{ missing: "`label`, `id`, `hintId`, `errorId`, `tipId`" }` |

- [ ] **Step 2:** `pnpm exec vitest run --project node test/oxlint/renderer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write `namesUsed` and the rules,** and add them to `index.ts` and `oxlint.json`. The missing names follow the order of the spec.
- [ ] **Step 4:** same command, then `pnpm lint:forms`. Expected: PASS, and nothing on the stories.
- [ ] **Step 5: Test the config.** In `test/oxlint/form.test.ts`, the rules of `oxlint.json` are the rules of the plugin, 16 in all, with the levels of the spec: 10 errors and 6 warnings.
- [ ] **Step 6:** `pnpm verify && pnpm verify:package`, commit `feat(oxlint): add the rules on wrappers and renderers`.

### Task 6: Docs

**Files:**
- Create: `stories/linting/{setup,form,fields,rows,renderers}.mdx`
- Modify: `.storybook/main.ts`, `README.md`, `TODO.md`

- [ ] **Step 1: Write the pages,** titled `OmegaForm/Linting/…`: *Setup*, *Form*, *Fields and schemas*, *Rows and unions*, *Wrappers and renderers*. Each rule has one sentence on why, a wrong example and a right one. *Setup* has the `extends` line, how to change a level, a disable comment with its reason, and the alpha warning with version 1.97.0:

```ts
// oxlint-disable-next-line omega-form/no-placeholder -- the brand guide asks for it
SignupForm.Input(h, "code", { attrs: { placeholder: "ABC-123" } })
```

- [ ] **Step 2:** add "Linting" and its five pages to the order in `.storybook/main.ts`, after "Translations".
- [ ] **Step 3:** in the README, a short section with the `extends` line and a link to *Setup*.
- [ ] **Step 4:** in `TODO.md`, tick the plugin in phase 8 and replace its list of rules with links to the spec and the docs. Copy the spec's known limits there. Move "Next step" to the micro-skill.
- [ ] **Step 5:** `pnpm verify && pnpm build-storybook`, then open the five pages in Storybook and check that the examples show. Commit `docs: the oxlint plugin`.
