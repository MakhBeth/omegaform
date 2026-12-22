# Inputs 4.1: Registry, Renderer Contract and Text Inputs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `Input` picks a renderer from a typed registry, built-in or added in `init`, and draws the text inputs: `string`, `email`, `password`, `text`, `tel`, `url`, `search`, `color`, with a persistent hint, extra HTML attributes, a replaceable `wrapper` and summary, and a `clear` part.

**Architecture:** `Input` stays the reader that runs on every edit: it resolves the type (explicit, else detected from the field's metadata) and hands plain props to one `Control` component. `Control` builds a `Field<V>` from its props and calls the renderer, so Effect UI still skips every field whose props didn't change. The compiler checks each path against the renderer it gets, with the types tried in a prototype.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/html`), `vitest` 5.1.2 with `@effect/vitest`, Playwright for the browser tests.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), sections *Input selection*, *Renderer contract*, *Wrapper and CSS*; [UX principles](../../../README.md#ux-principles); [phase 4 of the TODO](../../../TODO.md#phase-4-input) with decisions 2 and 4.

**Tried before writing:** a throwaway prototype on `effect` 4.2.1, with `strict` and `exactOptionalPropertyTypes`, compiled every type in this plan: `renderer<V>`, the registry carried from `init` to `Input`, each `@ts-expect-error` case of Task 3, an override that changes a built-in's value, and `control` on `h.input`, `h.textarea` and `h.select` without `any` or an `unknown` return. A second round, after Codex's review, compiled the two overloads of `Input` and the leaf rule. It also showed that an Html view returns `View.Content<Msg>`, not `View.Node<Msg>`.

## Phase 4 in four plans

Each plan ends in working, tested software, and each later one adds its built-ins to the registry this one creates.

| Plan | What |
|---|---|
| **4.1, this one** | registry, `renderer<V>`, `Field<V>`, `wrapper`, `errors` in `init`, text inputs, `hint`, `attrs`, `clear` |
| 4.2 | `number` and `range`: decision 2, `pendingNumber`, keys and −/+ buttons |
| 4.3 | `boolean`, `radio`, `select` with ×, `multiple`, `autocomplete`, `autocompletemultiple`, options from the Schema |
| 4.4 | `date` and `time` in separate inputs |

## Global Constraints

- Only runtime dependency: `effect` 4.2.1, exact version. `src/core/` doesn't import from `effect/ui`.
- `strict` and `exactOptionalPropertyTypes` on. No `any` in public signatures.
- At most one full decode per revision of the draft. Reading `isValid` or rendering never decodes.
- Renderers draw from their props only (phase 3): typing in one field draws again only that field's `Control`. `test/ui/hundred.test.ts` stays green.
- Default texts in English, always replaceable through `trans`.
- OmegaForm sets `id`, `name`, `aria-required`, `aria-invalid`, `aria-describedby` and `disabled` on every control. `aria-required`, never `required` (phase 2). `attrs` can't set `id`, `name` and `value`. It overrides the others, and `type`, `form` and `required` too, which the oxlint plugin will flag (phase 8). Its `aria-describedby` joins OmegaForm's ids.
- Typing defaults from the README: `autocapitalize="none"`, `autocorrect="off"`, `spellcheck="false"`, overridable per field through `attrs`.
- Never emit HTML `maxlength` from `StringMeta.maxLength`, and `attrs` doesn't accept it.
- Few comments: only the non-obvious why, one line. A `// SAFETY:` comment before every type assertion.
- Every task ends with `pnpm verify` green, `pnpm lint:anti-slop` with no errors beyond the 4 already on `main`, and a commit without attribution lines.

## Choices of this plan

- **One `Control` for every type.** Its props carry the resolved `type`, and its view looks the renderer up in the registry. Its name stays `${name}Control`, which the phase 3 test counts.
- **The built-ins are a record typed by `Builtins`** instead of the spec's `Match`: a built-in type without its renderer fails to compile all the same, and the registry merges `inputs` over it by key.
- **`Field<V>` gains `control`.** The spec lists what a renderer reads; `control(builder)` also applies what OmegaForm sets, so a custom renderer can't forget the ids and the ARIA links. A renderer whose control lives in a component passes `f.attrs` as a prop instead, and names a group with `aria-labelledby={f.labelId}`. `pendingText` and `pendingNumber` come with plan 4.2, `options` with plan 4.3.
- **`blur()` is always sent.** Built-ins attach `blur` to every control, and `Control` forwards it to the form only for fields that drive the UI (`validateOnBlur`, `_tag`).
- **`unknown` and an unregistered type draw a text input.** A field detected as `unknown` draws one silently, as the spec's table says. `unknown` is a built-in like the others, so an override must keep it a `Renderer<string>`: a string `Schema.declare` is detected as `unknown`. A `type` missing from the registry at runtime, which the compiler already refuses, draws one with a single `console.warn` per form and type.
- **Detection in this plan:** `format: "email"` gives `email`, any other string `string`. A `date` field encoded as a string draws `string` until plan 4.4. Without `type`, the compiler accepts only paths whose value is exactly `string`, a `Redacted<string>` included: the other built-ins come with their plans.
- **`attrs` is checked by name and value** (Davide, 2026-12-22): a closed list of names, `aria-*` included (Effect UI's `AriaAttributes`), and the platform's values where it lists them. Effect UI alone checks only `role` and `aria-*`. Only `id`, `name` and `value` are refused: `value` would set an attribute nobody sees, since the control shows the draft through the `value` property. What else OmegaForm sets can be overridden, since a case may need it, and the oxlint plugin will warn about it in phase 8. No `pattern`, `minlength`, `min` or `max`: the Schema validates, and native constraints would set `:invalid` states that contradict it.
- **No default `autocomplete` on `password`:** OmegaForm can't tell `current-password` from `new-password`. `attrs` sets it.
- **`clear` restarts the form from the Schema's defaults**, as if it had been mounted without `initial` (Davide, 2026-12-22): baseline, draft, errors and submit attempts. It is a part for a button inside the form, like `reset`, because the page around a `Form` can't send it messages. Restarting from the page after `Submitted` is a new `key`.
- **The × to clear a field is for `select` and `autocomplete` only** (Davide, 2026-12-22): plan 4.3.
- **`errors` in `init` draws the content of the summary.** The container stays OmegaForm's: it holds the focus after a failed submit.

## Review Focus

1. `attrs` that clash with what OmegaForm sets: `id`, `name` and `value` stay OmegaForm's whatever their case, so the label and the summary link still reach the control, and an `aria-describedby` from `attrs` keeps the hint's and the error's ids before its own. → Task 1
2. A hint and an error together: `aria-describedby` names the hint, then the error, and the error's id leaves as soon as it is fixed. → Task 1
3. A page view that builds new `attrs` and `hint` objects on every edit: typing elsewhere still draws one `Control`. → Task 1
4. A value of another type in the draft, such as a number a server sent for a string field: the text renderers draw an empty control, not `123` coerced or `[object Object]`. → Task 2
5. A custom renderer that skips `wrap` but uses `control`: its own label names it and the summary link focuses it. → Task 4

## Files

| File | Responsibility |
|---|---|
| `src/ui/renderer.ts` (new) | `InputMessage`, `Field<V>`, `Renderer<V>`, `renderer`, `WrapperField`, `Wrapper`, `ControlAttributes`, `TextareaAttributes`, and the registry types |
| `src/ui/wrapper.ts` (new) | the default wrapper and the ids it links |
| `src/ui/inputs/text.ts` (new) | the text built-ins and `detect` |
| `src/ui/input.ts` | `Input` resolves the type; `Control` builds `Field<V>` and calls the renderer |
| `src/ui/field.ts` | `readField` gives the raw value and the node; `controlAttrs` links the hint and leaves `type` to the renderer |
| `src/ui/form.ts` | the `clear` part |
| `src/ui/errors.ts` | the summary's content from `init` |
| `src/core/shape.ts` | exports `Same` |
| `src/init.ts` | `init({ trans, inputs, wrapper, errors })`, the registry type through `make`, `renderer` and the contract's types exported |
| `test/ui/renderer.test.ts`, `test/ui/renderer.types.ts` (new) | registry, custom renderers, wrapper, errors, translated Vue tests |
| `test/ui/text.test.ts`, `test/ui/text.browser.test.ts` (new) | the text built-ins |
| `stories/inputs/` (new) | text types and a custom renderer |

---

### Task 1: Renderer contract, `Control` and the `string` renderer

**Files:** Create `src/ui/renderer.ts`, `src/ui/wrapper.ts`, `src/ui/inputs/text.ts`. Modify `src/ui/input.ts`, `src/ui/field.ts`, `src/ui/form.ts`. Test: `test/ui/input.test.ts`, `test/ui/hundred.test.ts`, create `test/ui/renderer.browser.test.ts`

**Interfaces — Produces:**

```ts
// renderer.ts
export const InputMessage = UiSchema.TaggedEnum({ Changed: { value: Schema.Unknown }, Cleared: {}, Left: {} })
export type InputMessage = typeof InputMessage.Type
export type Drawn = View.Content<InputMessage>
export type Attrs = Readonly<Record<string, string | undefined>>
type InputType = "text" | "email" | "password" | "tel" | "url" | "search" | "color" | "number" | "range"
  | "date" | "time" | "datetime-local" | "month" | "week" | "checkbox" | "radio" | "file" | "hidden"
export type ControlAttributes = Html.AriaAttributes & {
  readonly [data: `data-${string}`]: string | undefined
  readonly class?: string | undefined
  readonly style?: string | undefined
  readonly title?: string | undefined
  readonly lang?: string | undefined
  readonly dir?: "ltr" | "rtl" | "auto" | undefined
  readonly tabindex?: string | undefined
  readonly autofocus?: "" | undefined
  readonly readonly?: "" | undefined
  readonly placeholder?: string | undefined
  readonly list?: string | undefined
  readonly size?: string | undefined
  readonly autocomplete?: AutoFill | undefined   // lib.dom's tokens
  readonly inputmode?: "none" | "text" | "decimal" | "numeric" | "tel" | "search" | "email" | "url" | undefined
  readonly enterkeyhint?: "enter" | "done" | "go" | "next" | "previous" | "search" | "send" | undefined
  readonly autocapitalize?: "off" | "none" | "on" | "sentences" | "words" | "characters" | undefined
  readonly autocorrect?: "on" | "off" | undefined
  readonly spellcheck?: "true" | "false" | undefined
  // set by OmegaForm or the renderer: attrs overrides them, and the oxlint plugin warns (phase 8)
  readonly type?: InputType | undefined
  readonly form?: string | undefined
  readonly required?: "" | undefined
  readonly disabled?: "" | undefined
} & { readonly id?: never; readonly name?: never; readonly value?: never }
export type TextareaAttributes = ControlAttributes & {
  readonly rows?: string | undefined
  readonly cols?: string | undefined
  readonly wrap?: "soft" | "hard" | "off" | undefined
}
export type AttributesOf<T> = T extends "text" ? TextareaAttributes : ControlAttributes

export interface Field<V> {
  readonly path: string
  readonly type: string
  readonly id: string
  /** The wrapper's label: names a control that isn't labelable, such as a group, through `aria-labelledby`. */
  readonly labelId: string
  /** For a renderer that draws its own hint and error: `control` points `aria-describedby` at them. */
  readonly hintId: string
  readonly errorId: string
  readonly label: string
  readonly required: boolean
  readonly hint: string | undefined
  readonly errors: ReadonlyArray<string>
  readonly meta: FieldMeta | undefined
  readonly saving: boolean
  /** As the draft holds it: data from outside the form may not match `V`. */
  readonly value: V | null | undefined
  readonly change: (value: V) => InputMessage
  readonly clear: () => InputMessage
  readonly blur: () => InputMessage
  readonly control: <R>(builder: { readonly attrs: (attributes: Attrs) => R }) => R
  /** What `control` applies, for a control drawn inside a component: passed as a prop, applied to its focusable element. */
  readonly attrs: Attrs
  readonly wrap: (control: Drawn) => Drawn
}

export interface Renderer<V> {
  readonly render: (h: Html.H<InputMessage>, field: Field<V>) => Drawn
}
export const renderer: <V>(render: Renderer<V>["render"]) => Renderer<V>

export interface WrapperField {
  readonly id: string
  readonly labelId: string
  readonly label: string
  /** The translated "optional", or `undefined` on a required field. */
  readonly optional: string | undefined
  readonly hint: string | undefined
  readonly hintId: string
  readonly error: string | undefined
  readonly errorId: string
}
export type Wrapper = (h: Html.H<InputMessage>, field: WrapperField, control: Drawn) => Drawn

// wrapper.ts
export const defaultWrapper: Wrapper
// inputs/text.ts
export const stringInput: Renderer<string>

// field.ts: FieldView.value becomes `unknown`, and FieldView gains `node: Node | undefined`
export const controlAttrs: (
  state: { readonly invalid: boolean; readonly required: boolean; readonly hint: boolean },
  ids: { readonly id: string; readonly errorId: string; readonly hintId: string },
  path: string
) => Attrs
```

`InputOptions` gains `hint?: string` and `attrs?: ControlAttributes`; `Input`'s props schema gains `hint` and `attrs`, at runtime `Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))`: `undefined` removes an attribute, a renderer's default included. `ControlAttributes` accepts only the names it lists, the `aria-*` of Effect UI's `AriaAttributes` included, with the values the platform defines where it defines them: `autocomplete: "emial"`, `aria-labeledby`, `aria-invalid: "yes"`, a misspelt name or `maxlength` don't compile. `id`, `name` and `value` are `never`, so they fail even from a variable. A `Record<string, string>` still passes the check (verified with TypeScript 7.0.2), and Effect UI lowercases attribute names after the builder: `control` lowercases the names in `attrs`, keeps the `undefined` values, which remove an attribute, and drops `id`, `name` and `value`, so `ID` doesn't survive. `Control`'s props become `path`, `type`, `id`, `errorId`, `hintId`, `value` (`Schema.Unknown`), `label`, `required`, `optional`, `hint`, `errors` (`Schema.Array(Schema.String)`), `saving`, `guides`, `attrs` and `meta`. `form.field(path)` keeps its public shape: `value` stays the string it draws, `Predicate.isString(value) ? value : ""`, and the node stays out of it.

- [ ] **Step 1: Failing tests in `test/ui/input.test.ts`**

| Test | Expectation |
|---|---|
| `shows a hint and links it` | `Input(h, "name", { hint: "As on your passport" })`: `textbox("Name")` has the description `As on your passport`; after a failed submit its `aria-describedby` is `<hintId> <errorId>`, and after the fix `<hintId>` again |
| `passes attrs to the control` | `attrs: { autocomplete: "postal-code", placeholder: "e.g. 20121", class: "short" }` appear on the input |
| `keeps id, name and value` | `attrs` from a `Record<string, string>`, which the types let through: `{ ID: "x", Name: "y", VALUE: "v" }`: the label still names the control, `name` is the path, the control shows the draft |
| `lets attrs override what OmegaForm sets` | `attrs: { type: "search", required: "", disabled: "", "aria-invalid": "false" }`: `type="search"`, `required` present, disabled before any save, `aria-invalid="false"` after a failed submit |
| `joins aria-describedby` | `hint: "h"`, `attrs: { "aria-describedby": "z" }`: `aria-describedby` is `<hintId> z`, after a failed submit `<hintId> <errorId> z` |

In `test/ui/input.types.ts`, `attrs` compiles with `{ autocomplete: "postal-code", placeholder: "e.g. 20121", class: "short" }`, `{ autocomplete: "shipping street-address", "data-test": "x", "aria-label": "Street" }`, `{ autocomplete: undefined }` and `{ type: "search", required: "", disabled: "", form: "other", "aria-describedby": "z", "aria-invalid": "false" }`, and fails (`@ts-expect-error`) with `autocomplete: "emial"`, `inputmode: "number"`, `autocompelte: "email"`, `id: "x"`, `name: "y"`, `value: "v"`, `DISABLED: ""`, `maxlength: "3"`, `type: "numbr"`, `"aria-labeledby": "z"`, `"aria-invalid": "yes"`, `rows: "4"`, and with `attrs: stored` where `const stored = { id: "x" } as const`.

In a new `test/ui/renderer.browser.test.ts`: `a link of the summary reaches a control with clashing attrs`, with `attrs` `{ ID: "x" }` from a `Record<string, string>`, after a failed submit the summary link focuses the input.

In `test/ui/hundred.test.ts`, one field gets `hint: "h"` and `attrs: { autocomplete: "off" }` written inline in the page's view. The test `draws again only the fields that changed` keeps expecting 1 `HundredControl` per edit typed elsewhere.

- [ ] **Step 2: Run and see them fail**

Run: `pnpm check; pnpm exec vitest run test/ui/input.test.ts test/ui/hundred.test.ts test/ui/renderer.browser.test.ts`
Expected: FAIL on the new tests (unknown options `hint` and `attrs`, missing attributes)

- [ ] **Step 3: Implement**

`renderer.ts` and `wrapper.ts` as in the Interfaces. `defaultWrapper` draws what `Control` draws today, with the hint between label and control: `div > label#labelId[for] (label, " (optional)") + p#hintId + control + p#errorId`. `stringInput` draws `field.wrap(field.control(h.input.attrs({ type: "text", ...typing })).value(...).on("input", ...).on("blur", ...))`, where `typing` is the README's three defaults and the value is the draft's when it is a string, else `""`. `control` applies `{ ...controlAttrs(...), disabled, ...attrs }`, with `attrs` lowercased and without `id`, `name` and `value`, and `aria-describedby` as OmegaForm's ids followed by those of `attrs`. The builder's later `attrs` call wins over the renderer's, so `attrs` also overrides the typing defaults and `type`. `controlAttrs` no longer returns `type: "text"`, which would turn every renderer's control into a text input: each renderer sets its own, and `form.field(path).input` sets `type: "text"` itself. `Control` maps `Changed` to `ChangedField`, `Cleared` to `ChangedField` with `undefined`, and `Left` to `LeftField` only when `guides`.

- [ ] **Step 4: Run and see them pass**

Run: `pnpm exec vitest run test/ui`
Expected: PASS, every phase 2 and 3 test included

- [ ] **Step 5: Verify and commit**

Run: `pnpm verify && pnpm lint:anti-slop`
Expected: verify PASS; anti-slop shows only the 4 errors already on `main`

```bash
git add src/ui test/ui
git commit -m "feat(ui): draw inputs through renderers, with a hint and extra attributes"
```

### Task 2: Text built-ins and detection

**Files:** Modify `src/ui/inputs/text.ts`, `src/ui/input.ts`. Test: create `test/ui/text.test.ts`, `test/ui/text.browser.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
// inputs/text.ts
export const textInputs: {
  readonly string: Renderer<string>; readonly email: Renderer<string>; readonly password: Renderer<string>
  readonly text: Renderer<string>; readonly tel: Renderer<string>; readonly url: Renderer<string>
  readonly search: Renderer<string>; readonly color: Renderer<string>; readonly unknown: Renderer<string>
}
export const detect: (node: Node | undefined) => string
```

`detect`: a `string` with `format: "email"` gives `"email"`; any other `string` and a `date` encoded as a string give `"string"`; everything else `"unknown"`. `Input` draws `type ?? detect(node)`.

- [ ] **Step 1: Failing tests in `test/ui/text.test.ts`**, one `it.effect` per row, each checking the element and its attributes:

| `type` | Element | Attributes |
|---|---|---|
| none, plain string | `input` | `type="text"`, the three typing defaults |
| none, `format: "email"` | `input` | `type="email"`, `autocomplete="email"` |
| none, `format: "email"`, `attrs: { autocomplete: undefined }` | `input` | `type="email"`, no `autocomplete` |
| `password` | `input` | `type="password"`, no `autocomplete` |
| `text` | `textarea` | the three typing defaults, no `type` |
| `tel`, `url` | `input` | `type` and `autocomplete` of the same name |
| `search` | `input` | `type="search"` |
| `color` | `input` | `type="color"`, no typing defaults |
| `text`, `attrs: { spellcheck: "true" }` | `textarea` | `spellcheck="true"` |

Plus:
- `draws a value of another type as empty`: `initial: { name: 123 as never }` (with a `SAFETY:` comment) draws an empty `textbox("Name")`.
- `warns once for a type it doesn't know`: `type: "nope" as never` with `vi.spyOn(console, "warn")`, two edits: `type="text"`, one call containing `"nope"`.
- `edits and submits through every text type`: one form with each type; typing in each (`#ff0000` in `color`) and submitting emits every value as typed.

In `test/ui/text.browser.test.ts`: `Enter inserts a newline in a textarea`: typing `a{Enter}b` gives `"a\nb"` and no `Submitted`; Enter in a single-line input still submits. Composition and suggestions need nothing of ours: no renderer listens to `keydown`.

- [ ] **Step 2: Run and see them fail**

Run: `pnpm exec vitest run test/ui/text.test.ts test/ui/text.browser.test.ts`
Expected: FAIL (no `type` option at runtime, no textarea)

- [ ] **Step 3: Implement `textInputs` and `detect`**, sharing one helper with `stringInput` that takes the `type` and the extra attributes. The warning lives in a `Set` created in `inputFor`, one per form.

- [ ] **Step 4: Run and see them pass**

Run: `pnpm exec vitest run test/ui`
Expected: PASS

- [ ] **Step 5: Verify and commit**

Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src/ui test/ui
git commit -m "feat(ui): add the text inputs and detect email fields"
```

### Task 3: Registry in `init` and compile-time compatibility

**Files:** Modify `src/ui/renderer.ts`, `src/ui/input.ts`, `src/init.ts`, `src/index.ts`, `src/core/shape.ts`. Test: create `test/ui/renderer.types.ts`, `test/ui/renderer.test.ts`, `test/ui/stars.ts`; modify `test/ui/input.types.ts`, `test/ui/renderer.browser.test.ts`

**Interfaces — Consumes:** Tasks 1 and 2. **Produces:**

```ts
// shape.ts
export type Same<A, V>   // already there, now exported

// renderer.ts
export type Builtins = {
  readonly [K in "string" | "email" | "password" | "text" | "tel" | "url" | "search" | "color" | "unknown"]: Renderer<string>
}
/** Any renderer: a field typed `never` takes every `Field<V>`. */
export interface AnyRenderer { readonly render: (h: Html.H<InputMessage>, field: never) => Drawn }
export type Registry<I> = Omit<Builtins, keyof I> & I
/** An override keeps the value of the built-in it replaces. */
export type Overrides<I> = { readonly [K in keyof I & keyof Builtins]: Builtins[K] }
export type ValueAt<E, P extends string> = Editable<NonNullable<At<E, P>>>   // Editable opens a Redacted
export type Usable<E, P extends string, Reg, T>   // P when it fits, distributed over a union of paths

// init.ts
// two overloads, so the registry the compiler sees is the one passed
export interface Init {
  (options?: { readonly trans?: TransInput; readonly inputs?: never }): { readonly make: Make<Builtins> }
  <const I extends Readonly<Record<string, AnyRenderer>>>(options: {
    readonly trans?: TransInput
    readonly inputs: I & Overrides<I>
  }): { readonly make: Make<Registry<I>> }
}
export const init: Init

// input.ts: the helper make returns two overloads, so a `type` the compiler checked is always there at runtime
<M, const P extends Path<E>>(h: Html.H<M>, path: P & Usable<E, P, Reg, never>, options?: InputOptions & { readonly type?: undefined; readonly attrs?: ControlAttributes })
<M, const P extends Path<E>, const T extends keyof Reg & string>(
  h: Html.H<M>,
  path: P & Usable<E, P, Reg, T>,
  options: InputOptions & { readonly type: T; readonly attrs?: AttributesOf<T> }
)
```

`Usable` accepts leaves only, values with no path below them (`[Path<ValueAt, 1>] extends [never]`): the draft of a struct may lack its fields. Without `T`, it accepts a path whose `ValueAt` is exactly `string`. With `T`, it accepts it when `Reg[T]` is a `Renderer<V>` and `Same<ValueAt, V>`. `InputOptions` loses its type parameter, and `type` and `attrs` move to the overloads: `rows`, `cols` and `wrap` only with `type: "text"`, the textarea. `init` exports `renderer` and the types `Field`, `Renderer`, `InputMessage`, `Wrapper`, `WrapperField`, `Attrs`, `ControlAttributes`, `TextareaAttributes`. The registry at runtime is the built-ins with `inputs` over them.

- [ ] **Step 1: Failing type tests in `test/ui/renderer.types.ts`**, with `rating = renderer<number>((h, f) => f.wrap(Stars(h, { props: { value: f.value ?? 0, attrs: f.attrs, labelId: f.labelId }, onEmit: { Rated: ({ value }) => f.change(value) } })))`. `Stars`, in `test/ui/stars.ts`, draws native radios, so the browser gives it one Tab stop, the arrow keys and the disabled state: `fieldset[role=radiogroup][tabindex=-1]` with `attrs` (a `disabled` there disables every radio) and `aria-labelledby=labelId`, and five `input[type=radio]` sharing a `name`, each in a `label` with the text `1 star`…`5 stars`, checked when `n === value`; choosing the n-th emits `Rated({ value: n })`. Also `boxed = renderer<{ readonly score: number }>(...)`, and `omega = OmegaForm.init({ inputs: { rating, boxed } })`:

```ts
Form.Input(h, "score", { type: "rating" })
Form.Input(h, "maybe", { type: "rating" })                 // optional(NullOr(Number))
Form.Input(h, "secret")                                     // Redacted(String)
Form.Input(h, "name", { type: "text" })
// @ts-expect-error rating writes numbers and name is a string
Form.Input(h, "name", { type: "rating" })
// @ts-expect-error the registry does not contain stars
Form.Input(h, "score", { type: "stars" })
// @ts-expect-error a renderer that writes any number on 1 | 2 | 3
Form.Input(h, "small", { type: "rating" })
// @ts-expect-error no built-in for numbers yet: plan 4.2
Form.Input(h, "score")
// @ts-expect-error rating writes numbers
renderer<number>((_h, f) => f.wrap(f.control(_h.input).on("input", () => f.change("3"))))
// @ts-expect-error a type that may be missing at runtime
Form.Input(h, "score", maybeRating)                        // declare const maybeRating: { readonly type?: "rating" }
// @ts-expect-error a struct, whose draft may lack fields
Form.Input(h, "box", { type: "boxed" })                    // box: Struct({ score: Number })
// @ts-expect-error an override keeps the value of the built-in
OmegaForm.init({ inputs: { email: renderer<number>((h) => h.span("")) } })
// @ts-expect-error unknown is a built-in too
OmegaForm.init({ inputs: { unknown: renderer<number>((h) => h.span("")) } })
// @ts-expect-error a registry named but not passed
OmegaForm.init<{ readonly rating: typeof rating }>()
// @ts-expect-error a registry that may be missing at runtime
OmegaForm.init({ inputs: maybeInputs ? { rating } : undefined })   // declare const maybeInputs: boolean
// @ts-expect-error without inputs, only the built-ins
OmegaForm.init().make("Bare", User).Input(h, "score", { type: "rating" })
// options kept in a variable still carry their registry...
const stored = { trans: () => "", inputs: { rating } }
OmegaForm.init(stored).make("Stored", User).Input(h, "score", { type: "rating" })
// ...and still check their overrides
const wrong = { inputs: { email: rating } }
// @ts-expect-error an override keeps the value of the built-in
OmegaForm.init(wrong)
```

`attrs` follows `type`: `Form.Input(h, "bio", { type: "text", attrs: { rows: "4", wrap: "soft" } })` compiles, `rows` fails without `type` and with `type: "email"`.

In `test/ui/input.types.ts`, the existing cases stay: `country`, `mixed`, `any`, `address` and `nope` still fail.

- [ ] **Step 2: Failing behaviour tests in `test/ui/renderer.test.ts`**, translating the Vue tests:

| Test | From | Expectation |
|---|---|---|
| `draws a registered type` | `InputRegistry` 1 | `type: "rating"` draws the stars; pressing the third emits `score: 3` on submit |
| `names and describes a control drawn in a component` | | `radiogroup("Score")` exists; after a failed submit its description is the error and `aria-invalid="true"` |
| `disables a control drawn in a component while saving` | | with a `save` that waits on a `Deferred`: after submit every radio of `score` is disabled, and choosing one changes nothing until the save ends |
| `overrides a built-in for every field of that type` | `InputRegistry` 2, `createUseFormWithCustomInput` per-type | `inputs: { string }` draws its own markup for two string fields |
| `keeps the built-in when no entry matches` | `InputRegistry` 3 | with `inputs: { rating }`, a string field is a `textbox` |
| `hands the renderer its field` | `createUseFormWithCustomInput` props, `required` override and schema `required` | the renderer reads `id`, `label`, `required` from the schema and from `required: true`, and `errors` after a failed submit |
| `sends blur only for a field that drives the UI` | `createUseFormWithCustomInput` listeners | a custom renderer's `blur()` shows an error with `validateOnBlur: true`, and none without |
| `writes no option of Input as an attribute` | `InputAttributes` 1 and 4 | no attribute named `label`, `hint`, `type` (on a textarea), `attrs`, `validateOnBlur`, and none holding `[object Object]` |

In `test/ui/renderer.browser.test.ts`: `belongs to its native form` (`InputAttributes` 1): `input.form` is the page's `<form>`; `a link of the summary reaches a control drawn in a component`: after a failed submit, the link of `score` focuses the `rating` group.

`InputAttributes` 2 (`tel`) and 3 (unknown type) are covered by Task 2.

- [ ] **Step 3: Run and see them fail**

Run: `pnpm check; pnpm exec vitest run test/ui/renderer.test.ts test/ui/renderer.browser.test.ts`
Expected: FAIL (no `inputs` in `init`, unused `@ts-expect-error` lines)

- [ ] **Step 4: Implement** as in the Interfaces. `Make` and `Components` take `Reg` as a type parameter. `init` gains only `inputs` here: `wrapper` and `errors` come with Task 4.

- [ ] **Step 5: Run and see them pass**

Run: `pnpm check && pnpm exec vitest run test/ui`
Expected: PASS

- [ ] **Step 6: Verify and commit**

Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src test/ui
git commit -m "feat: register renderers in init and check them against each field"
```

### Task 4: `wrapper` and the summary in `init`

**Files:** Modify `src/ui/input.ts`, `src/ui/errors.ts`, `src/init.ts`. Test: `test/ui/renderer.test.ts`, `test/ui/renderer.browser.test.ts`, `test/ui/errors.test.ts`

**Interfaces — Consumes:** Task 3. **Produces:**

```ts
// errors.ts
export const SummaryMessage = UiSchema.TaggedEnum({ ClickedField: { id: Schema.String } })   // today's ErrorsMessage, renamed
export interface Summary {
  readonly title: string                          // "The form includes errors", through trans
  readonly general: ReadonlyArray<string>
  readonly entries: ReadonlyArray<{
    readonly path: string
    readonly label: string
    readonly message: string
    /** The control's id, when it is on the page. */
    readonly id: string | undefined
  }>
  /** Moves the focus to a control: `.on("click", summary.focus(id), { preventDefault: true })` on a link. */
  readonly focus: (id: string) => typeof SummaryMessage.Type
}
export type SummaryView = (h: Html.H<typeof SummaryMessage.Type>, summary: Summary) => View.Content<typeof SummaryMessage.Type>
```

Both overloads of `init` gain `wrapper?: Wrapper` and `errors?: SummaryView`. `wrapper` replaces `defaultWrapper` in every `Field<V>.wrap`. `init`'s `errors` draws inside OmegaForm's container, which keeps its ref, `id`, `tabindex="-1"`, `role="alert"` and `aria-live`.

- [ ] **Step 1: Failing tests**

| Test | File | Expectation |
|---|---|---|
| `draws every field in the wrapper from init` | `renderer.test.ts` | a `wrapper` that wraps in `section.field` and puts the error before the control: two fields, both wrapped, error before the input, `aria-describedby` unchanged |
| `lets a renderer skip the wrapper` | `renderer.test.ts` | a checkbox-like renderer with its own `label[for=f.id]`, `p#f.hintId`, `p#f.errorId` while it has an error, and `f.control(h.input.attr("type", "checkbox"))`: named by its own label; every id in `aria-describedby` names an element with text, and after the fix the error's id is gone |
| `draws the summary from init` | `errors.test.ts` | an `errors` view listing `entry.message` before `entry.label` in links built with `summary.focus`: text and `href` as drawn |

In `test/ui/renderer.browser.test.ts`: `focuses a renderer that skips the wrapper from the summary`, and `keeps the focus on a summary drawn from init`: after a failed submit the container has the focus, and a click on a link moves it to the field.

- [ ] **Step 2: Run and see them fail.** Run: `pnpm exec vitest run test/ui/renderer.test.ts test/ui/renderer.browser.test.ts test/ui/errors.test.ts`. Expected: FAIL (unknown `wrapper` and `errors` options)

- [ ] **Step 3: Implement.** `Errors` builds `Summary` from what its view computes today; the default view becomes a `SummaryView`.

- [ ] **Step 4: Run and see them pass.** Run: `pnpm exec vitest run test/ui`. Expected: PASS

- [ ] **Step 5: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src test/ui
git commit -m "feat: replace the wrapper and the summary from init"
```

### Task 5: The `clear` part

**Files:** Modify `src/ui/form.ts`. Test: `test/ui/form.test.ts`

**Interfaces — Produces:** `FormMessage.ClickedClear: {}`; the part `clear: p.part("button", ...)`, with `type="button"`. `ClickedClear` evolves `{ session: startSession(root), outdated: $.model.saving, rejected: [] }`.

- [ ] **Step 1: Failing tests in `test/ui/form.test.ts`**, with a schema whose `priority` has a constructor default `"Medium"` and `initial: { title: "Old", priority: "High" }`:

| Test | Expectation |
|---|---|
| `clears back to the schema's defaults` | after editing, a failed submit and `clear`: `title` empty, `priority` `Medium`, no error on the field or in the summary, `isDirty` false, `submitted` false |
| `a reset after clear stays on the defaults` | `reset` after `clear` keeps `title` empty and `priority` `Medium`: `clear` starts a new form |
| `clear while saving ignores the refusal` | clear during `save`, then `Rejected`: no errors shown; a success still emits `Submitted`, as with `reset` |

- [ ] **Step 2: Run and see them fail.** Run: `pnpm exec vitest run test/ui/form.test.ts`. Expected: FAIL (no `clear` part)

- [ ] **Step 3: Implement** as in the Interfaces.

- [ ] **Step 4: Run and see them pass.** Run: `pnpm exec vitest run test/ui`. Expected: PASS

- [ ] **Step 5: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add src/ui/form.ts test/ui/form.test.ts
git commit -m "feat(ui): add the clear part, which starts the form again from the schema's defaults"
```

### Task 6: Stories, keyboard check and TODO

**Files:** Create `stories/inputs/inputs.stories.ts`, `stories/inputs/text-types.ts`, `stories/inputs/custom-renderer.ts`, `test/ui/keyboard.browser.test.ts`. Modify `TODO.md`

- [ ] **Step 1: Stories**, in the shape of `stories/form` (one file per story, shown whole in the Code panel, `form.css` imported from `../form/form.css`):
  - `Text types`: one field per text type, a hint on one, `attrs: { autocomplete: "postal-code" }` on another.
  - `Custom renderer`: `rating` registered in `init`, with `wrapper` from `init` wrapping each field.

- [ ] **Step 2: Check them.** Run: `pnpm build-storybook`. Expected: build succeeds; both stories render in `pnpm storybook`.

- [ ] **Step 3: Keyboard only, in `test/ui/keyboard.browser.test.ts`.** `reaches everything with the keyboard`: a form with every text type, the `rating` renderer, the summary and the submit button. Tab from before the form focuses each control in page order, the rating group once (on its first radio, nothing being checked), then the button; typing works in each text control; in the group Space checks the focused star, ArrowRight moves to the next and checks it, and Tab leaves the group; Enter submits; after a failed submit the summary has the focus, Tab reaches its links in order, and Enter on a link focuses its field. Run: `pnpm exec vitest run test/ui/keyboard.browser.test.ts`. Expected: PASS.

- [ ] **Step 4: TODO.** Phase 4 lists the four plans. Tick: registry (`init` with `inputs`, `wrapper`, `errors`), renderers from props, compatibility with the design's cases, `string`/`email`/`password`/`text`/`unknown`, `hint`, extra attributes, `tel`/`url`/`color`/`search`, never `maxlength`, unknown type with a warning, replaceable `wrapper`, keyboard-only check of the text inputs, Enter in textareas, typing defaults and `autocomplete` tokens, `clear`, the tests translated (`InputRegistry`, `InputAttributes`, `createUseFormWithCustomInput`). Move what is left to plans 4.2–4.4.

- [ ] **Step 5: Verify and commit.** Run: `pnpm verify && pnpm lint:anti-slop`

```bash
git add stories/inputs test/ui/keyboard.browser.test.ts TODO.md
git commit -m "docs: stories for the text inputs and a custom renderer, TODO for plan 4.1"
```
