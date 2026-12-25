# The oxlint plugin

Phase 8 of the [TODO](../../../TODO.md). Davide approved the approach, the blur, large form and annotation rules, and the limits on 2026-12-25.

**(call)** marks a choice Davide hasn't commented on: the author of this document proposes it.

## Why

TypeScript refuses a wrong path, but not a form without its `Status`. The plugin catches the mistakes that compile and that people who fill in the form would notice, with a message that says what to write instead. It serves whoever writes the form, person or agent.

## Goals

- The 16 rules listed in the TODO, in `@omega-effect/form/oxlint`.
- One line turns them all on, each at its own level:

```json
{ "extends": ["./node_modules/@omega-effect/form/oxlint.json"] }
```

- No false alarm on our stories. When a rule can't see enough, it stays silent.

## Not goals

- Autofixes, rule options, ESLint support, type information.
- Checking what TypeScript already refuses.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Follow the import of `OmegaForm` | Precise, but blind when `init` lives in a shared file, which is what our docs suggest |
| **Recognize the shape of the code** (chosen) | Works across files. It may take someone else's `Form` for ours, so the ones imported from `effect` and `effect/*` are excluded |

## What counts as a form

`X.Form(h, { view: (parts) => … })`, or `Form(h, …)` after `const { Form, Input } = form.make(…)`. The view is written inline. A form whose view is a reference (`view: drawView`) isn't checked.

- **The owner** is `X`, or none when destructured. With two forms on a page, `B.Errors(h)` doesn't count for form `A`.
- **Other components** (`Input`, `AutoGen`, `Errors`, `Status`) are the calls that get the same `h` and have the same owner. They count anywhere in the outermost function around the form, so `const errors = A.Errors(h)` above it counts. What is inside the view of another form doesn't, also when the same form is on the page twice with two keys. Renaming works when destructuring: `const { Form, Errors: Summary } = …`.
- **Parts** are read from the parameter of the view: `({ submit: send }) => send(h.button)` and `(parts) => parts.submit(h.button)` both draw `submit`.
- **A row** is the first parameter of an inline function given to a method of `rows`, where `rows` comes from `array(…)`: `people.rows.map((person) => …)`, `({ remove }) => …` included.
- **An unseen helper** is a call that gets `h`, or the whole object of the parts, and whose name starts with a lowercase letter: `fields(h)`. Every rule marked "missing" below is silent when the view has one, because the helper may draw what is missing.

## The rules

An error is something that breaks for people, or that is lost without a word. A warning is advice that a disable comment can decline.

### The form

| Rule | Level | Reports |
| --- | --- | --- |
| `no-make-in-view` | error | `make("Name", schema)` inside a `view`, or inside a function whose first parameter is `h` |
| `require-root-part` (missing) | error | A view that never draws `root` |
| `no-disabled-submit` | error | `.disabled(…)`, `.attr("disabled", …)` or `.attrs({ disabled })` on `submit(…)`, or on the element given to it |
| `errors-before-buttons` | warn **(call)** | `Errors` after `submit`, or between two `Input` or `AutoGen`. Before the first field is fine (Davide, 2026-12-25): the sources disagree between there and right before the button, and the focus moves to `Errors` anyway. Silent without `submit`, with more than one `Errors` or `submit`, and when `Errors` or `submit` is kept in a variable, because the code no longer says where it is drawn. An `Input` or `AutoGen` in a variable is skipped |
| `require-errors-on-large-form` (missing) | warn | No `Errors` in a view that draws `submit`, with more than 2 `Input`, or with an `AutoGen` without `pick` |
| `require-status-with-save` (missing) | error **(call)** | No `Status` when the `make` of the form, in the same file, has `save` |

### Fields and schemas

| Rule | Level | Reports |
| --- | --- | --- |
| `annotate-after-check` | error | `.annotate({ title })` or `.annotate({ format })` followed by `.check(…)` in the same chain |
| `no-blur-validation-everywhere` | warn **(call)** | At least 2 `Input`, all with `validateOnBlur: true` |
| `no-placeholder` | warn | `placeholder` in the `attrs` of an `Input` |
| `owned-attrs` | warn | `type`, `form`, `required`, `disabled`, `aria-required` or `aria-invalid` in the `attrs` of an `Input`. With `undefined` too, which removes what OmegaForm sets, except for `form` and `required`, which it never sets |

### Rows and unions

| Rule | Level | Reports |
| --- | --- | --- |
| `require-status-with-rows` (missing) | error | A view that draws the `remove` of a row, `person.remove(…)` or `remove(…)` when destructured, without `Status` |
| `require-add-with-rows` | warn | A list whose `rows` are drawn and whose `add` isn't. Silent when the list is given whole to something else |
| `branch-input-in-match` | error | Two `Input` at `address` and `address.street`, for each one outside a `Match`, a ternary, `&&`, `if` or `switch`. In a row, `${row.path}.address` is compared only with paths that start from the same `row`: two lists may both call it that |

### Wrappers and renderers

| Rule | Level | Reports |
| --- | --- | --- |
| `wrapper-complete` | error | A `wrapper` written inline in `init` that doesn't use one of `label`, `labelId`, `id`, `optional`, `hint`, `hintId`, `error`, `errorId`, `tip`, `tipId` or the control |
| `no-control-in-paragraph` | error | The control inside `h.p(…)` or `h.p….children(…)`, at any depth |
| `renderer-complete` | error | A `renderer` that uses neither `f.control` nor `f.attrs`, or one without `f.wrap` that doesn't use one of `f.label`, `f.id`, `f.hintId`, `f.errorId`, `f.tipId` |

`wrapper-complete` and `renderer-complete` are silent when the field is given whole to something else: `drawLabel(f)`.

## The messages

Each one says what happens to people, then what to write. `{{…}}` is filled in.

| Rule | Message |
| --- | --- |
| `no-make-in-view` | `make` in a view creates a new form at every render, and what people wrote is lost. Move it to the top level of the module. |
| `require-root-part` | Without `root` nothing submits this form. Wrap the fields: `root(h.form).children(…)`. |
| `no-disabled-submit` | A disabled button can't say what is missing, and it loses the focus. Remove `disabled`: OmegaForm ignores further presses while it saves. |
| `errors-before-buttons` | People can miss errors after the button, or between two fields. Put `Errors(h)` right before `submit`, or before the first field. |
| `require-errors-on-large-form` | With this many fields an error can be off screen. Add `Errors(h)` right before `submit`. |
| `require-status-with-save` | Without `Status` screen readers don't hear that the form is saving. Add `Status(h)` after `submit`. |
| `annotate-after-check` | An annotation before `.check` is lost, and OmegaForm doesn't see this `{{key}}`. Move `.annotate` after the last `.check`. |
| `no-blur-validation-everywhere` | Errors on every field interrupt people while they fill in the form. Keep `validateOnBlur` only on fields that change something else on the page. |
| `no-placeholder` | A placeholder goes away as soon as people type. Use `hint`, which stays: `{ hint: "…" }`. |
| `require-status-with-rows` | Without `Status` screen readers don't hear that the row is gone. Add `Status(h)` after `submit`. |
| `require-add-with-rows` | This list has no `add` button. OmegaForm moves the focus there when the last row goes, and can use it to show people a list with an error. Draw `{{list}}.add(h.button)`, or disable this rule if the list has a fixed length. |
| `branch-input-in-match` | `{{path}}` and `{{other}}` belong to different branches. Draw each one only on its own branch, inside `Match.tag`. |
| `wrapper-complete` | This wrapper never uses {{missing}}, so people miss that part of the field. |
| `no-control-in-paragraph` | OmegaForm hands over the control in a `div`, which can't be in a paragraph: on pages rendered by the server the browser closes the paragraph early. Use `h.div`. |
| `renderer-complete` | This renderer never uses {{missing}}. Use `f.wrap(f.control(…))`, or draw the label, hint, error and tip with their ids. |

`owned-attrs` has one message for each attribute:

| Attribute | Message |
| --- | --- |
| `type` | `type` changes the control, not how OmegaForm reads it. Choose a `kind` instead. |
| `form` | `form` ties the control to another form, so Enter no longer submits this one. Remove it. |
| `required` | `required` makes some screen readers call an empty field invalid before any submit. Use the `required` option of `Input`. |
| `disabled` | OmegaForm sets `disabled` while it saves, and this overrides it. Remove it. For a value people can't change, show text instead of a field. |
| `aria-required` | OmegaForm sets `aria-required` from the schema. Use the `required` option of `Input`. |
| `aria-invalid` | OmegaForm sets `aria-invalid` with the error, and moves the focus by it. Remove it. |

## Constraints

- No new runtime dependency. `@oxlint/plugins` gives only types, and stays in `devDependencies`: the published `.d.ts` doesn't name it.
- oxlint marks JS plugins as alpha and outside semver. An update of oxlint may break the plugin: the docs say so, and the version we test with.

## How it is tested

- Each rule has valid and invalid code, through oxlint's `RuleTester` in Vitest.
- `pnpm lint` runs the published config on `stories`, with warnings denied. The tests stay out: they draw incomplete forms on purpose.
- `pnpm verify:package` installs the package in an empty project, and checks that oxlint passes a good form and refuses a bad one.

## Tried before writing

On oxlint 1.97.0, with a throwaway prototype of 14 rules:

- The plugin loads from a package, both by name and through `extends`. In this repository the package finds itself by name.
- `RuleTester` runs in Vitest with TypeScript code.
- On the stories there was one false alarm, `require-errors-on-large-form` on a page without a submit button. The rule now looks for `submit`.
- On the 6 OmegaForm files that agents wrote for the benchmark, nothing was reported.

## Known limits

- `require-status-with-save` doesn't see a `make` in another file.
- `branch-input-in-match` doesn't see a view that draws only `address`: the rule reads the code and not the types.
- `require-status-with-rows` doesn't know that an `AutoGen` draws a list, and doesn't see a row drawn by a function defined elsewhere, `people.rows.map(drawPerson)`.
- `errors-before-buttons` reads the order in the code: when `Errors` and a field are on two branches of a ternary, as in a form with steps, it can warn for nothing.
- `wrapper-complete` and `renderer-complete` check that each piece is used, not that it ends up on the right element.
