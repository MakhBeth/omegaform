# Inputs 4.2: `number` and `range` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a number field gets its own text input that keeps what people type (`-`, `1,`, `1,50`), steps with the keys and −/+ buttons, and an opt-in `range`; `min`, `max`, `step` and `largeStep` reach both through `Input`'s options.

**Architecture:** the draft holds the number, or a `PendingNumber` while the text isn't one yet. The text of a complete number (`1,50` for `1.5`) lives in a small component inside the `number` renderer, and shows only while it still reads as the draft's value: a reset, a step or a change from outside wins by itself. Parsing, formatting, limits and steps are pure functions in `src/core/number.ts`.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/html`), `vitest` 5.1.2 with `@effect/vitest`, Playwright for the browser tests.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), *Draft* and *Renderer contract*; [UX principles](../../../README.md#ux-principles); [plan 4.2 in the TODO](../../../TODO.md#plan-42-number-and-range) with decision 2.

**Tried before writing**, in throwaway prototypes:

- In Chromium, a renderer with the text in a component: typing `1,50` draws `1`, `1,`, `1,5`, `1,50` and nothing in between, a digit typed in the middle keeps the caret there, two clicks in one task step twice, `-` survives a failed submit, and a reset empties it.
- Every type in this plan compiles, on a 1000-field schema too. There, computing the options from `At<E, P>` directly stops TypeScript with TS2589. The form in Task 2 doesn't.
- Chromium's `Input.imeSetComposition`, through Vitest's `cdp()`, gives a real composition: Enter arrives with `isComposing` true and `keyCode` 229.

## Global Constraints

- Only runtime dependency: `effect` 4.2.1, exact version. `src/core/` doesn't import from `effect/ui`.
- `strict` and `exactOptionalPropertyTypes` on. No `any` in public signatures.
- Renderers draw from their props only: `test/ui/hundred.test.ts` stays green.
- Default texts in English, always replaceable through `trans`.
- `<input type="text">`, no `role="spinbutton"`. The mouse wheel never changes the value.
- The Schema validates. Limits guide the keys, the buttons and the slider; they never block or correct typed text.
- `inputmode`: `numeric` for integers, `decimal` for decimals, none where negatives are allowed.
- Few comments: only the non-obvious why, one line. A `// SAFETY:` comment before every type assertion.
- Work on the branch `feat/numbers`. Every task ends with `pnpm verify` green, `pnpm lint:anti-slop` with no errors beyond the 4 already on `main`, and a commit without attribution lines.

## Choices of this plan

- **One separator is always the decimal one:** `1,5` and `1.5` are the same number, and so are `1,234` and `1.234`, in any language. Text with two separators (`1.234,5`), an exponent or letters is not a number: it stays on screen and the submit says "Enter a number".
- **The separator OmegaForm writes comes from `trans`**, key `form.decimal_separator`, `.` by default. It serves for initial values and steps. It follows the language of the page and its live switch, and the server writes what the browser does, unlike the runtime's locale. It can be `.` or `,`, the two people can type. No thousands separators.
- **Unfinished text stops the keys and the buttons.** Stepping from `-` would replace what the person typed.
- **An empty field steps from 0**, then into the limits. A step never goes against its direction: `+` on 50 with a maximum of 10 leaves 50, `−` goes to 10.
- **`min` and `max` from the options replace the Schema's**, for a limit that depends on another field. Without them the Schema's are used. An exclusive limit becomes the nearest value inside: the next integer, else one step away.
- **`step` is 1 and `largeStep` ten times `step`** unless given.
- **The limits in the `hint` are written by the developer**, like any hint: OmegaForm doesn't generate one.
- **`range` shows its value next to the slider**, hidden from screen readers, which already read it from the slider. When the field is empty there is no number, although the native thumb sits in the middle.
- **Only the buttons announce the value**, in a `role="status"` next to them: after a key the focus is on the text itself.

## Review Focus

1. Pasted text with spaces around (`" 12 "`) is the number 12, and a field holding only spaces is empty, not an error nobody can see. → Tasks 1, 2
2. An optional or nullable field with `-` in it says "Enter a number", not "Enter a valid value". → Task 1
3. `attrs: { readonly: "" }` or `{ disabled: "" }`, or a form that is saving: neither keys nor buttons change the value. → Task 3
4. Decimal steps don't leave float noise: 0.1 + 0.2 shows `0.3`. → Task 1
5. `range` with an initial 150 and a maximum of 200 starts at 150, not at the browser's default maximum of 100. → Task 4

## Files

| File | Responsibility |
|---|---|
| `src/core/number.ts` (new) | reads, writes and steps a number; its limits |
| `src/core/validate.ts` | the message of a number inside a union |
| `src/core/trans.ts` | the three new keys |
| `src/ui/renderer.ts` | `NumberOptions`, `Numeric`, new members of `Field<V>`, `Builtins` with numbers |
| `src/ui/input.ts` | the options, and what `Control` hands to the renderer |
| `src/ui/inputs/number.ts` (new) | the `number` renderer and its component |
| `src/ui/inputs/range.ts` (new) | the `range` renderer |
| `src/ui/inputs/index.ts` (new) | every built-in, and `detect`, moved from `text.ts` |
| `test/core/number.test.ts`, `test/ui/number.test.ts`, `test/ui/number.browser.test.ts` (new) | tests |
| `stories/inputs/numbers.ts` (new) | the story |

---

### Task 1: Numbers in the core

**Files:** Create `src/core/number.ts`, `test/core/number.test.ts`. Modify `src/core/validate.ts` (`AnyOf` in `collect`), `src/core/index.ts`. Test: `test/core/validate.test.ts`

**Interfaces — Produces:**

```ts
export interface Limits {
  readonly min: number | undefined
  readonly max: number | undefined
  readonly step: number
  readonly largeStep: number
}
export const parseNumber: (text: string) => number | undefined
export const formatNumber: (value: number, separator: string) => string
export const limitsOf: (meta: NumberMeta | undefined, options: { readonly [K in keyof Limits]?: number | undefined }) => Limits
export const stepNumber: (value: number | undefined, by: number, limits: Limits) => number
```

- [ ] **Step 1: Failing tests in `test/core/number.test.ts`**

| Function | Cases |
|---|---|
| `parseNumber` | `"1.5"`, `"1,5"`, `"1,50"` → 1.5; `" 12 "` → 12; `",5"` → 0.5; `"-3"` → -3; `"1,234"` → 1.234; `"007"` → 7. `undefined` for `""`, `"-"`, `"1,"`, `"1.234,5"`, `"1e5"`, `"Infinity"`, `"12a"`, and 400 nines |
| `formatNumber` | `(1.5, ",")` → `"1,5"`; `(1234567.891, ".")` → `"1234567.891"`; `(1e21, ".")` → `"1000000000000000000000"`; `(1e-7, ".")` → `"0.0000001"` |
| `limitsOf` | no meta, no options → `{ min: undefined, max: undefined, step: 1, largeStep: 10 }`; `step: 0.5` → `largeStep: 5`; `minimum: 1, maximum: 9` → 1 and 9; integer with `exclusiveMinimum: 0, exclusiveMaximum: 10` → 1 and 9; decimal with `exclusiveMinimum: 0`, `step: 0.1` → `min: 0.1`; `minimum: 1` with `exclusiveMinimum: 5`, integer → `min: 6`; option `min: 3` over `minimum: 1` → 3 |
| `stepNumber` | `(0.1, 0.2)` → 0.3; `(undefined, 1)` → 1; `(undefined, 1)` with `min: 18` → 18; `(9, 10)` with `max: 10` → 10; `(50, 1)` with `max: 10` → 50; `(50, -1)` with `max: 10` → 10; `(0.5, -1)` with `min: 1` → 0.5 |

- [ ] **Step 2: Failing test in `test/core/validate.test.ts`**, `asks for a number where the field may be empty`: with `NullOr(Schema.Finite)`, `optional(Schema.Finite)` and `NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 9 })))` holding `pendingNumber("-")`, the message is `validation.number.expected {"actualValue":"-"}`. `NullOr(Schema.Redacted(Schema.Finite))` with the same text gives `<redacted>`. `NullOr(Schema.Literals([1, 2]))` keeps its message.

- [ ] **Step 3: Run and see them fail.** Run: `pnpm exec vitest run test/core`. Expected: FAIL (no `number.ts`; `validation.not_a_valid`)

- [ ] **Step 4: Implement.**
  - `parseNumber`: trims, matches `/^-?(\d+([.,]\d+)?|[.,]\d+)$/`, and refuses what isn't finite.
  - `formatNumber`: `toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 100 })` with `.` replaced, since `String` writes exponents.
  - `stepNumber`: a value already at or past the limit in the direction of `by` stays; else `(value ?? 0) + by`, rounded to the most decimals among the two, then kept within the limits.
  - `validate.ts`: `AnyOf` with no inner issues, at a path whose node is a `number`, gives `validation.number.expected` with `shown(...)` of its input. It comes after the custom message and the literal options.

- [ ] **Step 5: Run and see them pass.** Run: `pnpm exec vitest run test/core`. Expected: PASS

- [ ] **Step 6: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src/core test/core
git commit -m "feat(core): read, write and step numbers"
```

### Task 2: The `number` text input

**Files:** Create `src/ui/inputs/number.ts`, `src/ui/inputs/index.ts`, `test/ui/number.test.ts`. Modify `src/ui/renderer.ts`, `src/ui/input.ts`, `src/ui/inputs/text.ts`, `src/core/trans.ts`, `src/init.ts`. Test: `test/ui/renderer.types.ts`, `test/ui/input.types.ts`, `test/ui/text.test.ts`

**Interfaces — Consumes:** all of Task 1; `pendingNumber` from `core/draft.ts`.

**Interfaces — Produces:**

```ts
// trans.ts, in MessageParams. Defaults: ".", "Increase {label}", "Decrease {label}"
readonly "form.decimal_separator": Record<never, never>
readonly "form.increase": { readonly label: string }
readonly "form.decrease": { readonly label: string }

// renderer.ts
export interface NumberOptions {
  readonly min?: number | undefined
  readonly max?: number | undefined
  /** What an arrow key or a button adds: 1 unless given. */
  readonly step?: number | undefined
  /** What Page Up and Page Down add: ten steps unless given. */
  readonly largeStep?: number | undefined
}
type NoNumberOptions = { readonly [K in keyof NumberOptions]?: never }
// Through `Usable`: reading `At<E, P>` here stops TypeScript on a 1000-field schema (TS2589).
export type NumberOptionsAt<E, P extends string> =
  [Usable<E, P, Builtins, "number">] extends [never] ? NoNumberOptions : NumberOptions

export interface Numeric extends Limits {
  readonly integer: boolean
  readonly decimalSeparator: string
  readonly increase: string
  readonly decrease: string
}

// Field<V> gains
/** Text that isn't a number yet, such as `-`. `value` is `undefined` meanwhile. */
readonly pendingText: string | undefined
readonly pendingNumber: [V] extends [number] ? (text: string) => InputMessage : never
/** On a number field only. */
readonly numeric: Numeric | undefined

// Builtins gains  & Record<"number", Renderer<number>>
// Fits, when T is never:  Same<V, string> extends true ? true : Same<V, number>

// inputs/number.ts
export const numberInput: Renderer<number>
// inputs/index.ts
export const builtins: Builtins
export const detect: (node: Node | undefined) => string   // a "number" node gives "number"
```

Both overloads of `Input` intersect their options with `NumberOptionsAt<E, P>`: `Typed<T> & …`, `Untyped & …`. `init.ts` exports `NumberOptions` and `Numeric`.

- [ ] **Step 1: Failing type tests**, in `renderer.types.ts` unless said. `score` is a `Schema.Number`, `maybe` an optional nullable one:
  - Compile: `Input(h, "score")`, `Input(h, "score", { min: 1, step: 0.5 })`, `Input(h, "maybe", { max: 1 })`, `Input(h, "score", { kind: "rating", max: 5 })`. The `@ts-expect-error` "no built-in for numbers yet" goes, and so does the one on `age` in `input.types.ts`.
  - `@ts-expect-error`: `min` on `name`, with and without `kind: "textarea"`; `small` (`1 | 2 | 3`) and `either` (string or number) without `kind`; `attrs: { rows: "1" }` on `score`; `init({ inputs: { number: renderer<string>(…) } })`.
  - `text.test.ts`: `Options` takes `Exclude<keyof Builtins, "number" | "range">`.

- [ ] **Step 2: Failing tests in `test/ui/number.test.ts`**

| Test | Expectation |
|---|---|
| `draws a text input with the keyboard of its numbers` | `type="text"`, no `role`; `inputmode` `numeric` for an integer ≥ 0, `decimal` for a decimal ≥ 0, absent for one without a minimum; `attrs: { inputmode: "text" }` wins |
| `takes either separator and keeps the text` | typing `1,50`, then blur: still `1,50`; submit emits 1.5; same with `1.50`. This and the next translate `DecimalSeparatorInput` |
| `keeps text that isn't a number through a failed submit` | `-`, `1,` and `1.234,5` each: nothing emitted, text unchanged, error "Enter a number" |
| `empties` | clearing the text of a nullable field emits `null`; text of only spaces does the same |
| `a reset takes the text away` | from initial 1.5: after `-`, and after `7`, a reset shows `1.5` |
| `writes the separator of the translation` | initial 1.5 with `trans: { "form.decimal_separator": "," }` shows `1,5` |
| `draws a value of another type as empty` | initial `"abc"` on the number field shows `""` |
| `hands unfinished text to a custom renderer` | `renderer<number>` using `pendingNumber("-")`: then `value` is `undefined` and `pendingText` is `"-"` |

- [ ] **Step 3: Run and see them fail.** Run: `pnpm check; pnpm exec vitest run test/ui/number.test.ts`. Expected: FAIL (unknown options, no `number` built-in)

- [ ] **Step 4: Implement.**
  - `Input` computes `numeric` when the field's node is a number, from `limitsOf(node, options)` and `form.trans`, and passes it to `Control` as a plain struct prop: passing `trans` itself would draw every field again on each edit. The four options become props of `Input` and stay out of `readField`'s overrides.
  - `Control` turns a `PendingNumber` in the draft into `value: undefined` and `pendingText`; `pendingNumber(text)` sends `Changed` with `pendingNumber(text)` from the core.
  - The component `OmegaFormNumber`: props `value`, `pendingText`, `attrs`, `numeric`; Model `{ text: string }`; the shown text is

    ```ts
    pendingText ?? (!Predicate.isNumber(value) ? "" : parseNumber(text) === value ? text : formatNumber(value, decimalSeparator))
    ```

    On `input` it stores the text and emits one of: cleared when `text.trim()` is empty, changed with the parsed number, pending with the text. On `blur` it emits left. The renderer maps these onto `clear`, `change`, `pendingNumber` and `blur`, inside `wrap`.
  - The typing defaults of `text.ts` apply here too.

- [ ] **Step 5: Run and see them pass.** Run: `pnpm check && pnpm exec vitest run test/ui`. Expected: PASS, `hundred.test.ts` included

- [ ] **Step 6: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src test
git commit -m "feat(ui): add the number input, which keeps the text people type"
```

### Task 3: Keys, buttons and announcement

**Files:** Modify `src/ui/inputs/number.ts`. Test: `test/ui/number.test.ts`, create `test/ui/number.browser.test.ts`

**Interfaces — Consumes:** `stepNumber`, `Numeric`, the component of Task 2. Its Model gains `announced: string`.

Around the input, in one `div`: the − button, the input, the + button, then `<span role="status">`, always there and visually hidden by an inline style, since OmegaForm has no stylesheet yet. Each button: `type="button"`, `tabindex="-1"`, `aria-label` from `numeric.decrease` or `numeric.increase`, `aria-controls` with the input's id.

- [ ] **Step 1: Failing tests in `test/ui/number.test.ts`**, on `quantity`, an integer from 1 to 20:

| Test | Expectation |
|---|---|
| `steps with the keys` | from 5: ArrowUp 6, ArrowDown 5, PageUp 15, PageUp 20, PageDown 10, Home 1, End 20 |
| `follows the options` | `{ min: 3, max: 8, step: 2, largeStep: 4 }` from 4: ArrowUp 6, PageUp 8, Home 3 |
| `leaves Home and End to the caret without limits` | value unchanged on a field with no limits |
| `leaves keys with a modifier alone` | Shift, Ctrl, Alt or Meta with ArrowUp or Home: unchanged |
| `buttons step, say it and stay out of the tab order` | names "Increase Quantity" and "Decrease Quantity", `tabindex="-1"`, `aria-controls` the input's id; a click on + from 5 gives 6 and the status reads `6`; typing empties the status; a key leaves it empty |
| `the buttons speak the language of the page` | `trans: { "form.increase": ({ label }) => \`Aumenta ${label}\` }` names the button "Aumenta Quantity" |
| `leaves unfinished text alone` | with `-` in the field, ArrowUp and a click on + change nothing |
| `a field that can't be edited doesn't step` | `attrs` with `readonly: ""` or `disabled: ""`: both buttons `disabled`, ArrowUp changes nothing; while the form saves, the buttons are `disabled` |
| `a step rechecks an error on show` | after a failed submit with 25, − gives 20 and the error goes |

- [ ] **Step 2: Failing tests in `test/ui/number.browser.test.ts`**, mounted as in `text.browser.test.ts`:

| Test | Expectation |
|---|---|
| `keeps the caret while typing` | `1,50`, caret after the `1`, type `2`: `12,50`, `selectionStart` 2 |
| `two clicks in one task step twice` | `button.click()` twice from 5: 7 |
| `the wheel changes nothing` | a `wheel` event on the focused input: value unchanged |
| `Home without limits moves the caret` | `selectionStart` 0, value unchanged |
| `Enter that confirms a composition doesn't submit` | through `cdp()`: `Input.imeSetComposition` with `4`, `Input.dispatchKeyEvent` `rawKeyDown` Enter with `windowsVirtualKeyCode: 229`, `Input.insertText` `4`: nothing emitted, value `4`; a plain Enter then submits. Same on a `string` input |

- [ ] **Step 3: Run and see them fail.** Run: `pnpm exec vitest run test/ui/number.test.ts test/ui/number.browser.test.ts`. Expected: FAIL (no buttons, no steps)

- [ ] **Step 4: Implement.**
  - `keydown` with `{ preventDefault: true }`: the handler returns a message only when the key acts, so every other key keeps its default. It ignores `composing` and modifiers.
  - The message carries what to do (by how much, or to which limit), and `update` computes from `$.props.value`: a handler that captured the value would lose the second of two quick clicks.
  - "Can't be edited" is `attrs.disabled !== undefined || attrs.readonly !== undefined`: saving already sets `disabled` there.
  - The buttons send `blur` too, for `validateOnBlur`.

- [ ] **Step 5: Run and see them pass.** Run: `pnpm exec vitest run test/ui`. Expected: PASS

- [ ] **Step 6: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src/ui/inputs/number.ts test/ui
git commit -m "feat(ui): step a number with the keys and the buttons"
```

### Task 4: `range`

**Files:** Create `src/ui/inputs/range.ts`. Modify `src/ui/renderer.ts` (`Builtins`: `"number" | "range"`), `src/ui/inputs/index.ts`. Test: `test/ui/number.test.ts`, `test/ui/number.browser.test.ts`, `test/ui/renderer.types.ts`

**Interfaces — Produces:** `export const rangeInput: Renderer<number>`

- [ ] **Step 1: Failing tests**
  - Types: `Input(h, "score", { kind: "range", min: 0, max: 5 })` compiles; `{ kind: "range" }` on `name` is a `@ts-expect-error`.
  - `draws a slider with its limits and value`: on `quantity`, `type="range"`, `min="1"`, `max="20"`, `step="1"`, no `aria-required`, which a slider doesn't take; the value next to it, in a `span` with `aria-hidden="true"`, written with the decimal separator, and empty when the field is.
  - `a number field is never a slider by itself`: without `kind` it is `type="text"`.
  - Browser, `starts at its value whatever the limits`: initial 150 with `max: 200` gives `slider.value` `"150"`; ArrowRight gives 151 in the draft and next to the slider.

- [ ] **Step 2: Run and see them fail.** Run: `pnpm check; pnpm exec vitest run test/ui/number.test.ts test/ui/number.browser.test.ts`. Expected: FAIL (no `range`)

- [ ] **Step 3: Implement.** Set `min`, `max` and `step` before `value`: the browser clamps a value to the limits it has at that moment. `aria-required` is removed after `control`, which sets it.

- [ ] **Step 4: Run and see them pass.** Run: `pnpm check && pnpm exec vitest run test/ui`. Expected: PASS

- [ ] **Step 5: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src test
git commit -m "feat(ui): add the opt-in range input"
```

### Task 5: Story, keyboard check and docs

**Files:** Create `stories/inputs/numbers.ts`. Modify `stories/inputs/inputs.stories.ts`, `test/ui/keyboard.browser.test.ts`, `TODO.md`, `docs/superpowers/specs/2026-12-16-omegaform-effect-ui-design.md`

- [ ] **Step 1: Story `Numbers`**, whole in the Code panel like the others:
  - `guests`, an integer from 1 to 20, hint "From 1 to 20";
  - `children`, an integer ≥ 0, whose `max` is the current `guests` from the form's `values`, when that is a number: the limit that depends on another field;
  - `price`, a decimal ≥ 0 with `step: 0.5`;
  - `temperature`, with negatives;
  - `volume`, `kind: "range"`, 0–100, tip "Prefer a number input, or radio buttons for a few choices: a slider is hard to set to an exact value."

- [ ] **Step 2: Check it.** Run: `pnpm build-storybook`. Expected: build succeeds, and the story renders in `pnpm storybook`.

- [ ] **Step 3: Keyboard.** In `reaches everything with the keyboard`, add a `number` and a `range` field: Tab stops once on each, skipping − and +, and the arrows change both. Run: `pnpm exec vitest run test/ui/keyboard.browser.test.ts`. Expected: PASS

- [ ] **Step 4: Docs.**
  - `TODO.md`: tick plan 4.2, `DecimalSeparatorInput` among the translated tests, the IME check for the text inputs and `number`; drop the half-typed number from the core's deferred items, keeping the `NullOr(Literals)` one; "Next step" becomes plan 4.3. Known limits of 4.2: `1,234` pasted as thousands reads as 1.234; an empty `range` shows its thumb in the middle; a number past 2^53 loses digits in the value, not on screen.
  - Spec: `Field<V>` gains `numeric`; in the `number` row, "control that preserves typed text" replaces "to be chosen in phase 4".

- [ ] **Step 5: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add stories test/ui/keyboard.browser.test.ts TODO.md docs
git commit -m "docs: story for the numbers, TODO for plan 4.2"
```
