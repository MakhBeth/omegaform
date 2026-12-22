# Inputs 4.3: choices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a field with a closed list of values gets a control to choose from it: checkbox, radio buttons, select, autocomplete, and the two forms that take several values.

**Architecture:** `Input` works out the options (passed, else from the Schema) and hands them to the renderer as plain data. A choice renderer is typed with an opaque `Choice`, so it can only write a value it got from `options`. `boolean`, `radio` and `select` are native elements; `multiple` wraps the kit's `Select`, `autocomplete` and `autocompletemultiple` its `Combobox`.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/html`, `effect/ui/kit`), `vitest` 5.1.2 with `@effect/vitest`, Playwright.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), *Input selection* and *Renderer contract*; [UX principles](../../../README.md#ux-principles); [plan 4.3 in the TODO](../../../TODO.md#plan-43-choices) with decision 4.

**Tried before writing:** the types below compile on a small schema with 24 cases and on one with 1000 fields. Reading the type of the field inside `options` stops TypeScript there (TS2589): the values are inferred from the options and compared inside `Usable`, in the one conditional per path that is already there.

## Global Constraints

- Only runtime dependency: `effect` 4.2.1, exact version. `src/core/` doesn't import from `effect/ui`.
- `strict` and `exactOptionalPropertyTypes` on. No `any` in public signatures.
- Renderers draw from their props only: `test/ui/hundred.test.ts` stays green.
- Default texts in English, always replaceable through `trans`.
- No `switch` renderer. No `placeholder`.
- Few comments: only the non-obvious why, one line. A `// SAFETY:` comment before every type assertion.
- Work on the branch `feat/choice-inputs`. Every task ends with `pnpm verify` green, `pnpm lint:anti-slop` with no errors beyond the 4 already on `main`, and a commit without attribution lines.

## Choices of this plan

- **Options are `{ value, label }`.** Without them a literal is its own label, and `true` / `false` read "Yes" / "No".
- **A closed list never needs options, an open type always does:** `Schema.String` with `kind: "select"` compiles only with `options`.
- **A value in the draft that isn't among the options is added to them.** What is on screen is what gets submitted, also when the options depend on another field.
- **Checkbox:** label beside it, without the wrapper, as the spec says. No `aria-required`: a boolean accepts `false`, and "required" would tell people they have to tick it.
- **An unanswered yes/no question is `Schema.Literals([true, false])`.** A `Schema.Boolean` starts at `false`, so its radio buttons start on "No".
- **Select:** a blank first option, for no value. × is drawn while there is a value, on required fields too, as today. It stays out of the tab order like −/+: the blank option does the same from the keyboard.
- **Autocomplete:** typing highlights the first match, so Enter picks it. Enter on text that matches nothing doesn't submit. Leaving the field with the exact text of an option picks it; other text goes, and the field shows the value it holds.
- **Several values:** choosing none empties the field as `clear` does. `multiple` writes the values in the order of the options, so ticking one off and on again leaves the form clean. `autocompletemultiple` keeps the order in which they were picked, the one Backspace undoes.
- **A list that accepts `[]` is optional**, as a string that accepts `""` already is.
- **An error on one item (`days.1`) belongs to the field that draws the list**, in the field and in the summary.

## Review Focus

1. `initial` with a value out of the list, or options that change under the value: it stays visible and the submit says what is wrong. → Tasks 1, 2
2. Numeric literals (`1 | 2 | 3`) come back as numbers, not as the text of the `<option>`. → Task 2
3. Two forms on one page, both with a radio field of the same name: choosing in one leaves the other alone. → Task 2
4. Someone types "Italy" in full and presses Tab: Italy is chosen. → Task 4
5. A form that is saving, or `attrs: { readonly: "" }`: neither the control nor × changes the value. → Tasks 2, 3, 4

## Files

| File | Responsibility |
|---|---|
| `src/core/meta.ts` | a list that accepts `[]` isn't required |
| `src/core/trans.ts` | the new keys |
| `src/ui/options.ts` (new) | the options of a field |
| `src/ui/renderer.ts` | `Choice`, `Option`, `Usable` with options, `Builtins` |
| `src/ui/input.ts`, `src/ui/form.ts` | the `options` option; errors inside a list |
| `src/ui/inputs/checkbox.ts`, `radio.ts`, `select.ts`, `multiple.ts`, `autocomplete.ts` (new) | the renderers |
| `src/ui/inputs/index.ts` | `builtins`, `detect` |
| `test/ui/choice.test.ts`, `test/ui/choice.browser.test.ts`, `test/ui/choice.types.ts`, `test/ui/thousand.types.ts` (new) | tests |
| `stories/inputs/choices.ts`, `choices.mdx` (new) | the story |

---

### Task 1: Options and their types

**Interfaces — produces:**

```ts
export interface Choice { readonly [choice]: true }                 // opaque: only `options` has one
export type ChoiceValue = string | number | boolean | bigint
export interface ChoiceOption<V> { readonly value: V; readonly label: string }    // passed to Input
export interface FieldOption { readonly value: Choice; readonly key: string; readonly label: string; readonly remove: string }
export interface ChoiceTexts { readonly clear: string; readonly noMatch: string; readonly close: string; readonly removed: string }
// Field<V> gains
readonly options: ReadonlyArray<FieldOption>
readonly texts: ChoiceTexts | undefined      // on a field with options only
// Usable gains the values of the options passed, `never` for none
export type Usable<E, P extends string, Reg, T, O = never>
// src/ui/options.ts
export const optionsFor: (node: Node | undefined, given: ReadonlyArray<ChoiceOption<unknown>> | undefined, held: unknown, trans: Trans | undefined) => ReadonlyArray<FieldOption> | undefined
```

`key` is `String(value)`: what an `<option>` or the kit holds. Trans keys: `form.yes`, `form.no`, `form.empty` "Empty" (a `""` without a label of its own), `form.clear` `{ label }` "Clear Country", `form.remove` `{ label }` "Remove Italy", `form.removed` "removed", `form.no_match` "No option matches", `form.close` "Close".

- [x] **Step 1:** `test/ui/choice.types.ts` with the accepted and refused calls: every built-in on its field; a value out of the list, an open string without options, several values on one, one on several, structs, `any`, a template literal, options on a text input. `test/ui/thousand.types.ts`: the same calls on 1000 fields. Turn the refusals of `country` and `small` in `input.types.ts` and `renderer.types.ts` into accepted calls.
- [x] **Step 2:** core test: `Array(Literals)` isn't required, `NonEmptyArray(Literals)` is.
- [x] **Step 3:** implement. `share` in `form.ts` moves an error inside a drawn list to the path of the list.

### Task 2: `boolean`, `radio`, `select`

- [x] **Step 1:** tests in `choice.test.ts`: checkbox toggles, has its label after it and links hint, error and tip; no `aria-required`. Radio: `radiogroup` named by the label, numbers come back as numbers, "Yes" / "No" for booleans. Select: options from the Schema and passed; blank option clears; a held value out of the list is drawn; × empties, says "Clear Country", goes while the field is empty and is disabled while saving or `readonly`.
- [x] **Step 2:** browser tests: × leaves the focus on the select; two forms with the same radio name.
- [x] **Step 3:** implement. `readonly` draws a select, checkbox or radio group `disabled`, as `range` does.

### Task 3: `multiple`

- [x] **Step 1:** browser tests: open with the keyboard, pick two, the draft holds them in the order of the options, picking off the last one empties the field, `aria-invalid` / `aria-describedby` / `aria-required` on the trigger, an error on one item shows on the field and links from the summary.
- [x] **Step 2:** implement over the kit's `Select`, with OmegaForm's attributes applied after the part.

### Task 4: `autocomplete`, `autocompletemultiple`

- [x] **Step 1:** browser tests: type and Enter picks without submitting, the next Enter submits; Enter on text without a match doesn't submit; Tab after an exact text picks it; Tab after other text shows the held value; × and Escape empty; a reset replaces the text; chips are removed with their button, named "Remove Italy", and with Backspace; an IME Enter doesn't submit.
- [x] **Step 2:** implement over the kit's `Combobox`. The text lives in the component and shows only while it is being edited, so a change from outside wins by itself.

### Task 5: Keyboard, story, docs

- [x] **Step 1:** the new controls in `keyboard.browser.test.ts`.
- [x] **Step 2:** story *Choices* with its MDX page, and the popup's styles in `form.css`.
- [x] **Step 3:** `TODO.md`, spec (`Field<V>`, `radio` and `autocomplete` rows), README if a principle changes. `pnpm verify && pnpm lint:anti-slop`.
