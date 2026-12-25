export type Arm = "manual" | "omegaform"
export type Scenario = "detailed" | "natural"

const COMPILER_RULES = `Output and compiler rules:
- Everything you need is provided in this prompt. Do NOT run shell commands or inspect files.
- Reply directly with ONLY the complete TypeScript code for the module (a single \`\`\`ts code block, or raw TypeScript, with no surrounding explanation).
- Must compile under strict TypeScript (\`strict: true\`, \`exactOptionalPropertyTypes: true\`, \`noUncheckedIndexedAccess: true\`, \`noUnusedLocals: true\`, \`verbatimModuleSyntax: true\`).
- Export \`SupplierPage\` as a named export accepting empty props \`{}\` and requiring only the \`SaveSupplier\` service.`

const armImportRule = (arm: Arm): string =>
  arm === "manual"
    ? "Allowed imports ONLY: `effect`, `effect/ui`, `effect/ui/html`, `effect/ui/kit`, and `./contract.ts`. Do NOT import `@omega-effect/form` or any other module."
    : "Required library: implement the form using `@omega-effect/form`. Allowed imports ONLY: `effect`, `effect/ui`, `effect/ui/html`, `effect/ui/kit`, `@omega-effect/form`, and `./contract.ts`."

const NATURAL_TASK_SPEC = `Implement a single TypeScript module exporting \`SupplierPage\` for the \`Supplier\` schema and \`SaveSupplier\` command imported from \`./contract.ts\`.

Goal:
Build a clean, accessible, production-ready Effect UI form prefilled with \`initialSupplier\` that validates against \`Supplier\`, lets users add and remove contacts, switches payout branch fields (\`Card\` vs \`Transfer\`), shows a clear saving state while \`SaveSupplier\` runs, displays server rejections if \`SaveSupplier\` fails (and clears stale confirmation messages on new submissions or rejections), and displays the confirmation string returned by \`SaveSupplier\` when saved.`

const DETAILED_TASK_SPEC = `Implement a single TypeScript module exporting \`SupplierPage\` for the \`Supplier\` schema and \`SaveSupplier\` command imported from \`./contract.ts\`.

Requirements (all will be verified in Chromium with Playwright):
1. Visible labels for all inputs with unique IDs (explicit \`<label for>\` for text inputs; explicit or wrapping \`<label>\` for radio choices). Prefill \`initialSupplier\`. Mark optional fields (\`notes\`) with \`(optional)\` in the label; do not put \`*\` on required fields.
2. Validate on submit (never show errors or \`aria-invalid="true"\` while typing or blurring before the first submit).
3. On invalid submit, show inline errors linked via \`aria-invalid="true"\` and \`aria-describedby\`, plus an error summary right before the submit button containing \`<a href="#<fieldId>">\` jump links.
4. On failed submit, move keyboard focus to the error summary container (not \`document.body\` or \`<form>\`); activating a summary link via keyboard focuses that control.
5. Once an error is visible, fixing that field clears its error live while typing without submitting again.
6. Render \`tier\` as visible radio buttons (\`Standard\`, \`Priority\`), not a \`<select>\`.
7. Render \`contacts\` as repeatable rows with stable keys (so removing row 1 preserves row 2's DOM node and value), an add button, a remove button per row, and enforce at least 1 contact on submit with a visible validation message.
8. Render \`payout\` as radio buttons (\`Card\`, \`Transfer\`) showing only the active branch's field (\`Holder\` or \`IBAN\`).
9. While \`SaveSupplier\` is in flight: disable form inputs, keep the submit button focusable with \`aria-disabled="true"\` (do NOT use native \`disabled\` on the submit button), ignore repeated submit clicks, and show a saving status message containing "saving" in a \`role="status"\` element.
10. If \`SaveSupplier\` fails with rejected errors (both field errors like \`{ path: "email", message }\` and general errors \`{ path: "", message }\`), display field errors on the rejected control (\`aria-invalid="true"\`) and all errors in the summary, clear any previous success confirmation, and clear a field's server error when edited.
11. On valid submit, decode the typed \`Supplier\` (empty \`notes\` becomes \`null\`), call \`SaveSupplier\`, and render the returned confirmation string in a \`role="status"\` region.
12. Pressing Enter in a single-line text input submits the form.`

const EFFECT_UI_REFERENCE = `Effect 4.2.1 / Effect UI API reference (example using an unrelated \`Signup\` schema):
- Core & schema validation:
  - \`import { Effect, Option, Result, Schema, SchemaIssue } from "effect"\`
  - \`Schema.decodeUnknownResult(Signup)(candidate, { errors: "all" })\`
  - \`const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()\` -> \`formatIssues(failure.issue).issues\` gives \`{ path, message }\`
- Effect UI components, commands, and validation helpers (\`effect/ui\`, \`effect/ui/html\`, \`effect/ui/kit\`):
  - \`import { Command, Component, Renderer, UiSchema, Validation } from "effect/ui"\`
  - \`import { Html, HtmlCommand } from "effect/ui/html"\`
  - \`import { Field, Fieldset, Form, FormFocusInvalid } from "effect/ui/kit"\`
  - \`const Message = UiSchema.TaggedEnum({ ChangedEmail: { value: Schema.String }, Submitted: {} })\`
  - \`export const SignupPage = Html.component({ name: "SignupPage", model: Model, message: Message }).make({ init: () => ..., update: { ChangedEmail: ($, { value }) => $.set({ ...$.model, email: value }), ... }, view: (h, state) => ... })\`
  - Commands: \`$.set(next).run(cmd1, cmd2)\`, \`Command.match(SaveSignup.make({ signup }), { onSuccess: (res) => Message.Saved({ res }), onFailure: ({ errors }) => Message.Refused({ errors }) })\`
  - Refs & focus: \`const SummaryRef = Html.ref("SummaryRef", "div")\`, \`HtmlCommand.focus(SummaryRef, () => Component.noop)\`, \`FormFocusInvalid.make({ ref: FormRef })\`
  - Custom DOM command: \`Command.make("FocusById", { args: { id: Schema.String } }, ({ id }) => Renderer.Refs.use((refs) => refs.lookup(SummaryRef)).pipe(Effect.map(Option.map((el) => { ... })), Effect.as(Component.noop)))\`
  - Kit headless primitives (optional): \`Field\` manages IDs/ARIA (\`field.root\`, \`field.label\`, \`field.control\`, \`field.error\`), \`Form\` handles \`novalidate\` + \`Submitted\` + focusing first invalid control, \`Validation.make\` provides flat-form rules and \`reject\`.
- HTML builder \`h\`:
  - \`h.form.attr("novalidate", "").on("submit", Message.Submitted(), { preventDefault: true }).children(...)\`
  - \`h.input.attrs({ id, type: "text", "aria-invalid": invalid ? "true" : undefined }).value(val).disabled(saving).on("input", ({ value }) => Message.ChangedEmail({ value }))\`
  - Radio: \`h.input.attrs({ type: "radio", name, value: opt }).checked(selected === opt).on("change", Message.Chose({ value: opt }))\`
  - Submit button: \`h.button.ref(SubmitRef).attrs({ type: "submit", "aria-disabled": saving ? "true" : undefined }).children("Save")\`
  - Link click: \`h.a.attr("href", \`#\${id}\`).on("click", Message.Focus({ id }), { preventDefault: true }).children(label)\`
  - Keyed elements: \`h.fieldset.key(String(row.key)).children(...)\``

const OMEGAFORM_REFERENCE = `OmegaForm API reference (example using an unrelated \`Signup\` schema):
- Import: \`import { OmegaForm } from "@omega-effect/form"\`
- Create the form at module level (never inside \`view\`):
  \`\`\`ts
  const SignupForm = OmegaForm.init().make("SignupForm", Signup, {
    save: (signup) => SaveSignup.make({ signup })
  })
  \`\`\`
  - \`save\` receives the decoded schema value and returns a \`Command\` whose error type is \`OmegaForm.Rejected\`.
- Render inside an Effect UI component \`view\`:
  \`\`\`ts
  SignupForm.Form(h, {
    props: { initial: { name: "Ada" } },
    onEmit: { Submitted: ({ value }) => Message.SignedUp({ result: value }) },
    view: ({ root, submit }) =>
      root(h.form).on("submit", Message.Attempted()).children(
        SignupForm.AutoGen(h),
        SignupForm.Errors(h),
        submit(h.button).children("Sign up"),
        SignupForm.Status(h),
        h.p.attr("role", "status").children(result === "" ? null : result)
      )
  })
  \`\`\`
- Built-in parts:
  - \`Form.AutoGen(h, options?)\`: renders all fields, radio groups for literals, repeatable arrays (with stable keys, Add/Remove, minLength errors), tagged union branch switching, and \`(optional)\` markers directly from the Schema.
  - \`Form.Input(h, path, options?)\`: binds a single field explicitly by typed path.
  - \`Form.Errors(h)\`: accessible error summary with \`#id\` jump links and focus management (place right before the submit button).
  - \`Form.Status(h)\`: persistent \`role="status"\` live region for saving and row removal announcements.
  - \`submit(h.button)\`: keeps the button focusable with \`aria-disabled="true"\` while saving, disables inputs, blocks double submit, and maps server \`OmegaForm.Rejected\` errors automatically.`

export const buildPrompt = (arm: Arm, contractSource: string, scenario: Scenario = "detailed"): string => [
  scenario === "natural" ? NATURAL_TASK_SPEC : DETAILED_TASK_SPEC,
  "",
  armImportRule(arm),
  "",
  COMPILER_RULES,
  "",
  "Here is `./contract.ts` (do not modify it):",
  "```ts",
  contractSource.trim(),
  "```",
  "",
  EFFECT_UI_REFERENCE,
  ...(arm === "omegaform" ? ["", OMEGAFORM_REFERENCE] : [])
].join("\n")
