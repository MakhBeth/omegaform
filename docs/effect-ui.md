# OmegaForm and Effect UI

Effect UI (`effect/ui` and `effect/ui/kit`) already ships headless form primitives and a validation helper. OmegaForm does not try to replace them: it sits a layer above them, and reuses kit primitives directly where their behaviour matches OmegaForm's UX rules.

Think of the split like this:

- **`effect/ui/kit` + `Validation`** is a general-purpose headless widget library (comparable to Base UI or Radix UI) paired with a lightweight validation helper for flat forms. It stays unopinionated so any app can wire its own architecture, markup, and UX.
- **OmegaForm** is a schema-driven, opinionated form library built on Effect UI. It derives the form from a single `Effect.Schema`, encapsulates form state and submission, and ships a deterministic, tested UX out of the box.

## What Effect UI already provides

- **Headless primitives (`effect/ui/kit`):** `Form`, `Field`, `Fieldset`, `Input`, `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Select`, `Combobox`, `Autocomplete`, `NumberField`, `DateField`, `DatePicker`, `TimeField`, `Switch`, `Slider`, `FileDrop`, and `FormFocusInvalid`. They manage IDs, ARIA attributes (`aria-invalid`, `aria-describedby`), focus on the first invalid control after submit, and data attributes (`data-touched`, `data-dirty`, `data-filled`, `data-disabled`).
- **Validation helper (`Validation` in `effect/ui`):** `Validation.make` defines per-field `required` messages and predicate rules (including `Rule.email`, `Rule.fromSchema`, cross-field rules, and async checks), supports `onChange` / `onBlur` / `onSubmit` modes, stores server rejections via `reject`, and bridges to `Field` through `fieldValidationProps`.

OmegaForm already builds on `effect/ui/kit` where the primitives fit: `FormFocusInvalid` in [`src/ui/form.ts`](../src/ui/form.ts), `Combobox` in [`src/ui/inputs/autocomplete.ts`](../src/ui/inputs/autocomplete.ts), and `Select` in [`src/ui/inputs/multiple.ts`](../src/ui/inputs/multiple.ts).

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
