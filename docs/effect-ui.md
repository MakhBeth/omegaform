# OmegaForm and Effect UI

Effect UI (`effect/ui` and `effect/ui/kit`) already includes headless primitives for forms and a validation helper. OmegaForm does not try to replace them. It is a layer above them, and it uses the primitives of the kit directly where their behaviour matches its UX rules.

The two have different roles:

- **`effect/ui/kit` + `Validation`** is a general-purpose library of headless widgets, comparable to Base UI or Radix UI. It comes with a lightweight validation helper for flat forms. It is not opinionated, so you can choose the architecture, the markup and the UX of your app.
- **OmegaForm** is an opinionated form library built on Effect UI. It derives the form from a single `Effect.Schema`, and it manages the state and the submission for you. Its UX is predictable, tested and ready to use.

## What Effect UI already provides

- **Headless primitives (`effect/ui/kit`):** `Form`, `Field`, `Fieldset`, `Input`, `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Select`, `Combobox`, `Autocomplete`, `NumberField`, `DateField`, `DatePicker`, `TimeField`, `Switch`, `Slider`, `FileDrop`, and `FormFocusInvalid`. They manage IDs and ARIA attributes (`aria-invalid`, `aria-describedby`). They move the focus to the first invalid control after a submit, and they set data attributes (`data-touched`, `data-dirty`, `data-filled`, `data-disabled`).
- **Validation helper (`Validation` in `effect/ui`):** `Validation.make` defines the `required` message and the rules of each field, including `Rule.email`, `Rule.fromSchema`, rules across fields and async checks. It supports the `onChange`, `onBlur` and `onSubmit` modes. It stores errors from the server with `reject`, and connects to `Field` through `fieldValidationProps`.

OmegaForm already uses the primitives of `effect/ui/kit` where they fit: `FormFocusInvalid` in [`src/form/form.ts`](../src/form/form.ts), `Combobox` in [`src/ui/inputs/autocomplete.ts`](../src/ui/inputs/autocomplete.ts), and `Select` in [`src/ui/inputs/multiple.ts`](../src/ui/inputs/multiple.ts).

## Key differences

| Area | Effect UI (`effect/ui/kit` + `Validation`) | OmegaForm |
| --- | --- | --- |
| **Source of truth** | You declare fields and rules in `Validation.make`, and write the code that decodes with an `Effect.Schema` separately. | Everything comes from one `Effect.Schema`: field paths, types, metadata, labels, options, limits, the draft, validation, and the decoded payload. |
| **Data shapes** | Flat field records (`Record<string, Field>`). | Nested structs, repeatable arrays (rows), discriminated/tagged unions with branch switching, `NullOr`, `optionalKey`, `Redacted`, and schema transformations. |
| **State & boilerplate** | Form state, messages (`UpdatedField`, `Blurred`, `Submitted`), `update` handlers, and the save lifecycle live in the `Model` and `update` of the parent component. | The form component manages them: the draft, validation, the `save` command, `Rejected` errors from the server, `Status`, `Errors` and reset. Each field renders again on its own. |
| **UX & accessibility** | Intentionally neutral. On each screen you choose when to validate, how to mark required fields, and how to handle error summaries, hints, saving states, i18n and styling. | Opinionated and tested by default. The form validates on submit, then updates only the errors that people can see. It has an error summary with `#id` links, `(optional)` instead of `*`, and hints and tips that stay visible instead of placeholders. Translations (`trans`) can change while the page is open. The stylesheet is optional and has its own layer. |
| **Control behaviour** | Standard widget conventions (for example, `NumberField` formats on blur and discards unfinished text such as `-`). | Preserves what people have not finished typing (`-`, `1,`, partial dates and times), so no text disappears without a message. Prefers visible choices (radio buttons and checkboxes) to `<select>`. |

## Why OmegaForm exists

1. **You write the schema once, and nothing gets out of sync.**
   In plain Effect UI, a single field typically appears in four places: the domain `Schema`, `Validation.make`, the component's `UiSchema.TaggedEnum` messages and `update` handlers, and the `Field` / `Input` view markup. For people, this is repetitive boilerplate. For coding agents, it means more tokens and more chances to make the four places disagree. In OmegaForm, you bind a field by its path, and TypeScript checks it against the schema.

2. **The UX is the same on every screen.**
   Good forms have to handle subtle cases:

   - While the form saves, the submit button uses `aria-disabled="true"`, so that it can keep the focus.
   - Keyboard focus never stays on a field that has just been disabled.
   - After a failed submit, the error summary receives the focus.
   - Once people see an error that involves several fields, the form checks it again as they type. It doesn't show unrelated errors too early.
   - When the language changes, people keep the focus and the text that they typed.

   OmegaForm implements these rules once and verifies them with browser tests. You don't have to write them again on every screen, and you can't break them by accident.

3. **You can build complex forms without extra code.**
   Some things are hard to maintain by hand with helpers for flat forms. Examples are nested objects, lists of rows, and branches that depend on a tagged union. Another is the difference between a missing key, `undefined`, `null` and an empty string. The core of OmegaForm handles all of them directly from the schema AST.

4. **OmegaForm keeps what people type.**
   Some controls of the kit make trade-offs that are reasonable for general use but conflict with the [UX principles](../README.md#ux-principles) of OmegaForm. For example, the `NumberField` of `effect/ui/kit` does not emit incomplete text, and it clears `-` on blur. OmegaForm keeps unfinished numbers visible, so that people can see and fix what they entered. OmegaForm wraps a primitive of the kit where it fits, and provides its own control where it doesn't.

## When to use Effect UI directly

Use `effect/ui/kit` (and `Validation`) directly when:

- You are building a custom renderer for OmegaForm, such as wrapping Effect UI's `Calendar` inside `OmegaForm.renderer` or `Input.make` ([calendar example](../stories/customization/calendar-input.ts)) while OmegaForm handles the schema, the label, validation and submission.
- You want UX conventions that differ from those of OmegaForm, and you have strong evidence that they will improve the UX. Examples are `onChange` validation before the first submit, a `*` on required fields, toggle switches, or custom formatting in `NumberField`.
