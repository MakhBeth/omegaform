export type Arm = "manual" | "omegaform"
export type Scenario = "detailed" | "natural"

const NATURAL_TASK_SPEC = `Implement a single TypeScript module exporting \`SupplierPage\` for the \`Supplier\` schema and \`SaveSupplier\` command imported from \`./contract.ts\`.

Shared contract (\`./contract.ts\`, already in the workspace — do not modify it):
- \`Supplier\`: Effect Schema struct with \`name\`, \`email\`, \`tier\` (\`"Standard" | "Priority"\`), \`contacts\` (array of \`{ name, phone }\`, min length 1), \`payout\` (tagged union: \`Card { holder }\` or \`Transfer { iban }\`), and \`notes\` (nullable string).
- \`initialSupplier = { name: "Ada", contacts: [{ name: "Ada", phone: "555 0100" }] }\`
- \`SaveSupplier\`: Effect UI \`Command.Service\` taking \`{ supplier: Supplier }\`, succeeding with \`string\`, failing with \`OmegaForm.Rejected\` (\`{ errors: ReadonlyArray<{ path: string; message: string }> }\`).

Goal:
Build a clean, accessible, production-ready Effect UI form prefilled with \`initialSupplier\` that validates against \`Supplier\`, lets users add/remove contacts, switches payout branch fields, shows a clear saving state while \`SaveSupplier\` runs, displays server rejections if \`SaveSupplier\` fails, and displays the returned confirmation string when saved.

Output rules:
- Everything you need is provided in this prompt. Do NOT run shell commands or inspect files.
- Reply directly with ONLY the complete TypeScript code for the module (a single \`\`\`ts code block, or raw TypeScript, with no surrounding explanation).
- Must compile under strict TypeScript (\`strict: true\`, \`exactOptionalPropertyTypes: true\`, \`noUncheckedIndexedAccess: true\`).
- Export \`SupplierPage\` as a named export.`

const DETAILED_TASK_SPEC = `Implement a single TypeScript module exporting \`SupplierPage\` for the \`Supplier\` schema and \`SaveSupplier\` command imported from \`./contract.ts\`.

Shared contract (\`./contract.ts\`, already in the workspace — do not modify it):
- \`Supplier\`: Effect Schema struct with:
  - \`name: Schema.NonEmptyString\`
  - \`email: Schema.String.check(Schema.isPattern(/^[^\\s@]+@[^\\s@]+$/)).annotate({ format: "email" })\`
  - \`tier: Schema.Literals(["Standard", "Priority"])\`
  - \`contacts: Schema.Array(Contact).check(Schema.isMinLength(1))\` where \`Contact = Schema.Struct({ name: Schema.NonEmptyString, phone: Schema.NonEmptyString }).annotate({ title: "Contact" })\`
  - \`payout: Schema.Union([Schema.TaggedStruct("Card", { holder: Schema.NonEmptyString }), Schema.TaggedStruct("Transfer", { iban: Schema.NonEmptyString.annotate({ title: "IBAN" }) })])\`
  - \`notes: Schema.NullOr(Schema.String)\`
- \`initialSupplier = { name: "Ada", contacts: [{ name: "Ada", phone: "555 0100" }] }\`
- \`SaveSupplier\`: Effect UI \`Command.Service\` taking \`{ supplier: Supplier }\`, succeeding with \`string\`, failing with \`OmegaForm.Rejected\` (\`{ errors: ReadonlyArray<{ path: string; message: string }> }\`).

Requirements (all will be verified in Chromium with Playwright):
1. Visible labels linked with \`<label for>\` to unique IDs. Prefill \`initialSupplier\`. Mark optional fields (\`notes\`) with \`(optional)\` in the label; do not put \`*\` on required fields.
2. Validate on submit (never show errors while typing or blurring before the first submit).
3. On invalid submit, show inline errors linked via \`aria-invalid="true"\` and \`aria-describedby\`, plus an error summary right before the submit button containing \`<a href="#<fieldId>">\` jump links.
4. On failed submit, move keyboard focus to the error summary; clicking a summary link focuses that control.
5. Once an error is visible, fixing that field clears its error live while typing without submitting again.
6. Render \`tier\` as visible radio buttons (\`Standard\`, \`Priority\`), not a \`<select>\`.
7. Render \`contacts\` as repeatable rows with stable keys, an "Add another" button, a "Remove" button per row, and enforce at least 1 contact on submit.
8. Render \`payout\` as radio buttons (\`Card\`, \`Transfer\`) showing only the active branch's field (\`Holder\` or \`IBAN\`).
9. While \`SaveSupplier\` is in flight: disable form inputs, keep the submit button focusable with \`aria-disabled="true"\` (do NOT use native \`disabled\` on the submit button), ignore repeated submit clicks, and show a saving status message in a \`role="status"\` element.
10. If \`SaveSupplier\` fails with rejected errors (e.g. \`{ path: "email", message: "..." }\` and \`{ path: "", message: "..." }\`), display field errors on the rejected control (\`aria-invalid="true"\`) and in the error summary, and clear a field's server error when edited.
11. On valid submit, decode the typed \`Supplier\` (empty \`notes\` becomes \`null\`), call \`SaveSupplier\`, and render the returned summary string in the page.
12. Pressing Enter in a single-line text input submits the form.

Output rules:
- Everything you need is provided in this prompt. Do NOT run shell commands or inspect files.
- Reply directly with ONLY the complete TypeScript code for the module (a single \`\`\`ts code block, or raw TypeScript, with no surrounding explanation).
- Must compile under strict TypeScript (\`strict: true\`, \`exactOptionalPropertyTypes: true\`, \`noUncheckedIndexedAccess: true\`).
- Export \`SupplierPage\` as a named export.`

const EFFECT_UI_REFERENCE = `Effect 4.2.1 / Effect UI API reference:
- Imports:
  - \`import { Effect, Option, Result, Schema } from "effect"\`
  - \`import { Command, Component, Renderer, UiSchema } from "effect/ui"\`
  - \`import { Html, HtmlCommand } from "effect/ui/html"\`
  - \`import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"\`
- Component definition:
  - \`const Message = UiSchema.TaggedEnum({ ChangedName: { value: Schema.String }, Submitted: {} })\`
  - \`export const SupplierPage = Html.component({ name: "SupplierPage", model: Model, message: Message }).make({ init: () => ..., update: { ChangedName: ($, { value }) => $.set(...), ... }, view: (h, state) => ... })\`
- Commands in \`update\`:
  - \`$.set(nextModel).run(cmd1, cmd2)\`
  - \`Command.match(SaveSupplier.make({ supplier }), { onSuccess: (summary) => Message.Saved({ summary }), onFailure: ({ errors }) => Message.Refused({ errors }) })\`
  - \`const MyRef = Html.ref("MyRef", "div")\` and \`HtmlCommand.focus(MyRef, () => Component.noop)\`
  - Custom DOM command: \`Command.make("Name", { args: { id: Schema.String } }, ({ id }) => Renderer.Refs.use((refs) => refs.lookup(MyRef)).pipe(Effect.map(Option.map((el) => ...)), Effect.as(Component.noop)))\`
- HTML builder \`h\`:
  - \`h.form.attr("novalidate", "").on("submit", Message.Submitted(), { preventDefault: true }).children(...)\`
  - \`h.input.attrs({ id, type: "text", "aria-invalid": invalid ? "true" : undefined }).value(val).disabled(saving).on("input", ({ value }) => Message.ChangedName({ value }))\`
  - Radio input: \`h.input.attrs({ type: "radio", name, value: opt }).checked(selected === opt).on("change", Message.ChangedTier({ value: opt }))\`
  - Button: \`h.button.ref(SubmitRef).attrs({ type: "submit", "aria-disabled": saving ? "true" : undefined }).children("Save")\`
  - Link click: \`h.a.attr("href", \`#\${id}\`).on("click", Message.Focus({ id }), { preventDefault: true }).children(label)\`
  - Keyed list elements: \`h.fieldset.key(String(row.key)).children(...)\``

const OMEGAFORM_REFERENCE = `OmegaForm API reference (import \`{ OmegaForm } from "@omega-effect/form"\`, or \`"../../src/index.ts"\` inside this repo):
- \`const SupplierForm = OmegaForm.init().make("SupplierForm", Supplier, { save: (supplier) => SaveSupplier.make({ supplier }) })\`
  - Create \`make(...)\` at module level (not inside \`view\`).
  - \`save\` takes the decoded \`Supplier\` and returns \`SaveSupplier.make({ supplier })\`.
- Inside an Effect UI component \`view(h, saved)\`:
  \`\`\`ts
  SupplierForm.Form(h, {
    props: { initial: initialSupplier },
    onEmit: { Submitted: ({ value }) => Message.Saved({ summary: value }) },
    view: ({ root, submit }) =>
      root(h.form).children(
        SupplierForm.AutoGen(h),
        SupplierForm.Errors(h),
        submit(h.button).children("Save"),
        SupplierForm.Status(h),
        saved === "" ? null : h.p(saved)
      )
  })
  \`\`\`
- \`SupplierForm.AutoGen(h)\` renders every field, radio group, repeatable array (with stable row keys, Add another / Remove), tagged union branch switcher, and optional \`(optional)\` marker from the Schema automatically.
- \`SupplierForm.Errors(h)\` renders the accessible error summary with \`#id\` jump links and focus handling; place it right before the submit button.
- \`SupplierForm.Status(h)\` renders the \`role="status"\` live region for saving and row removal announcements.
- \`submit(h.button)\` keeps the button focusable with \`aria-disabled="true"\` while saving, disables inputs, prevents double submits, and handles server \`OmegaForm.Rejected\` errors automatically.
- Import path for OmegaForm in this workspace: \`import { OmegaForm } from "../../src/index.ts"\`.`

export const buildPrompt = (arm: Arm, contractSource: string, scenario: Scenario = "detailed"): string => [
  scenario === "natural" ? NATURAL_TASK_SPEC : DETAILED_TASK_SPEC,
  "",
  "Here is `./contract.ts`:",
  "```ts",
  contractSource.trim(),
  "```",
  "",
  EFFECT_UI_REFERENCE,
  ...(arm === "omegaform" ? ["", OMEGAFORM_REFERENCE] : [])
].join("\n")
