# OmegaForm and Effect UI

Effect UI (`effect/ui` and `effect/ui/kit`) already ships headless form primitives and a validation helper. OmegaForm does not try to replace them: it sits a layer above them, and reuses kit primitives directly where their behaviour matches OmegaForm's UX rules.

Think of the split like this:

- **`effect/ui/kit` + `Validation`** is a general-purpose headless widget library (comparable to Base UI or Radix UI) paired with a lightweight validation helper for flat forms. It stays unopinionated so any app can wire its own architecture, markup, and UX.
- **OmegaForm** is a schema-driven, opinionated form library built on Effect UI. It derives the form from a single `Effect.Schema`, encapsulates form state and submission, and ships a deterministic, tested UX out of the box.

## What Effect UI already provides

- **Headless primitives (`effect/ui/kit`):** `Form`, `Field`, `Fieldset`, `Input`, `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Select`, `Combobox`, `Autocomplete`, `NumberField`, `DateField`, `DatePicker`, `TimeField`, `Switch`, `Slider`, `FileDrop`, and `FormFocusInvalid`. They manage IDs, ARIA attributes (`aria-invalid`, `aria-describedby`), focus on the first invalid control after submit, and data attributes (`data-touched`, `data-dirty`, `data-filled`, `data-disabled`).
- **Validation helper (`Validation` in `effect/ui`):** `Validation.make` defines per-field `required` messages and predicate rules (including `Rule.email`, `Rule.fromSchema`, cross-field rules, and async checks), supports `onChange` / `onBlur` / `onSubmit` modes, stores server rejections via `reject`, and bridges to `Field` through `fieldValidationProps`.

OmegaForm already builds on `effect/ui/kit` where the primitives fit: `FormFocusInvalid` in [`src/ui/form.ts`](../src/ui/form.ts), `Combobox` in [`src/ui/inputs/autocomplete.ts`](../src/ui/inputs/autocomplete.ts), and `Select` in [`src/ui/inputs/multiple.ts`](../src/ui/inputs/multiple.ts).

## Choosing a control

Start with native HTML when it meets the [UX principles](../README.md#ux-principles). Use `effect/ui/kit` for interactions the browser leaves to the app. Write a custom control when neither preserves the behaviour people need.

The last column gives the criteria for [decision 9](../TODO.md#open-decisions). The review is open.

| Control | Current use in OmegaForm | When to use the kit |
| --- | --- | --- |
| Single checkbox | Native checkbox | Keep the native control for a boolean. Consider `Checkbox` for a mixed state. |
| Checkbox group | Native checkboxes | Consider `CheckboxGroup` for a “Select all” checkbox that shows partial selection and remembers it. Preserve option order when writing the value. |
| Radio group | Native radio buttons | The browser handles Tab and arrow keys. Consider `RadioGroup` if people need to navigate read-only choices. Keep the clear button and focus return for optional groups. |
| Single select | Native `select` when requested | Keep the browser’s mobile picker. If people need to search, use `Combobox`. |
| Multiple select | Kit `Select` | Use its multiple selection mode when visible checkboxes do not fit. |
| Autocomplete | Kit `Combobox` | Reuse its popup and keyboard navigation for single and multiple choices. |
| Labels, descriptions and errors | OmegaForm wrapper | Try `Field` for IDs and ARIA attributes. Check separate hints and tips, errors on individual date parts and duplicate announcements from the summary. |
| Sections | Native `fieldset` and `legend` in [AutoGen](../src/ui/autogen.ts) | Try `Fieldset` if nested kit fields need to inherit the disabled state. |
| File upload | Planned example | Try `FileDrop` for drag and drop alongside a keyboard-accessible file picker. |
| Reordering rows | Rows support adding and removing | Try `SortableList` if reordering is added. Check that focus and row keys follow the moved row. |
| Range | Native `input type="range"` | Consider `Slider` for an interval with two independently adjustable endpoints. |
| Calendar | Kit `Calendar` in the [custom renderer example](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-customization-effect-ui--docs) | Use it for picking a day from a month. Keep the three text inputs for dates people already know. |

For example, with options A, B and C, ticking C then A gives `[A, C]` in OmegaForm. In Effect 4.2.1, `CheckboxGroup` appends each new selection and emits `[C, A]`. A renderer using the kit would still need to restore option order so clearing and reselecting a value leaves the draft unchanged.

## Key differences

| Area | Effect UI (`effect/ui/kit` + `Validation`) | OmegaForm |
| --- | --- | --- |
| **Source of truth** | Fields and rules are declared in `Validation.make`; domain decoding into an `Effect.Schema` is wired separately. | One `Effect.Schema` drives field paths, types, metadata, labels, options, limits, draft state, validation, and the decoded payload. |
| **Data shapes** | Flat field records (`Record<string, Field>`). | Nested structs, repeatable arrays (rows), discriminated/tagged unions with branch switching, `NullOr`, `optionalKey`, `Redacted`, and schema transformations. |
| **State & boilerplate** | Form state, messages (`UpdatedField`, `Blurred`, `Submitted`), `update` handlers, and save lifecycle live in the parent component's `Model` and `update`. | Encapsulated inside the form component: draft, validation session, `save` Effect command, `Rejected` server errors, `Status`, `Errors`, reset, and per-field re-rendering. |
| **UX & accessibility** | Intentionally neutral: you choose validation timing, required markers, error summaries, hints, saving states, i18n, and styling on each screen. | Opinionated and tested by default: submit-time validation with live correction of visible errors only, error summary with `#id` links, `(optional)` instead of `*`, persistent hints/tips instead of placeholders, reactive i18n (`trans`), and an optional layered stylesheet. |
| **Control behaviour** | Standard widget conventions (for example, `NumberField` formats on blur and discards unfinished text such as `-`). | Preserves unfinished user input (`-`, `1,`, partial dates and times) so nothing typed is silently wiped, and prefers visible choices (radios/checkboxes) over `<select>`. |

## Why OmegaForm exists

1. **Write the schema once, with zero wiring drift.**
   In plain Effect UI, a single field typically appears in four places: the domain `Schema`, `Validation.make`, the component's `UiSchema.TaggedEnum` messages and `update` handlers, and the `Field` / `Input` view markup. For humans that is repetitive boilerplate; for coding agents it means more tokens and more room for drift. In OmegaForm, binding a field by path checks everything against the schema at compile time.

2. **Deterministic UX instead of per-screen improvisation.**
   Good form UX has subtle edge cases: keeping the submit button focusable with `aria-disabled="true"` while saving, never leaving keyboard focus on a field that just became disabled, focusing the error summary on a failed submit, re-checking cross-field errors live once shown without surfacing unrelated errors too early, and preserving focus and input across locale switches. Encoding those rules once and verifying them with browser tests avoids re-inventing (or accidentally breaking) them on every screen.

3. **Complex domain forms without custom plumbing.**
   Nested objects, dynamic lists of rows, conditional branches driven by tagged unions, and the distinction between absent keys, `undefined`, `null`, and empty strings are hard to maintain by hand on top of flat form helpers. OmegaForm's core models them directly from the schema AST.

4. **Strict input preservation where kit widgets diverge.**
   Some kit controls make reasonable general-purpose trade-offs that clash with OmegaForm's [UX principles](../README.md#ux-principles). For example, `effect/ui/kit`'s `NumberField` does not emit incomplete text and clears `-` on blur, whereas OmegaForm keeps unfinished numbers visible so people can see and fix what they entered. Where a kit primitive fits, OmegaForm wraps it; where it conflicts with the UX contract, OmegaForm provides its own control.

## When to use Effect UI directly

Reach for `effect/ui/kit` (and `Validation`) directly when:

- You are building a custom renderer for OmegaForm, such as wrapping Effect UI's `Calendar` inside `OmegaForm.renderer` ([calendar example](../stories/customization/calendar-input.ts)) while letting OmegaForm handle the schema, label, validation, and submission.
- You want different UX conventions from OmegaForm's (for instance, live `onChange` validation before the first submit, inline `*` required markers, toggle switches, or custom `NumberField` formatting), if you have strong evidence that this will improve UX.
