# OmegaForm on Effect UI: where we stand

Updated on 2026-12-26. The [UX principles](README.md#ux-principles) guide the choices in the [design](docs/superpowers/specs/2026-12-16-omegaform-effect-ui-design.md). This file only tracks current status.

**Now:** [phase 7.bis](#phase-7bis-values-from-outside), a clean form after saving and a field written from outside, is on `main`: [design](docs/superpowers/specs/2026-12-26-values-from-outside-design.md) and [plan](docs/superpowers/plans/2026-12-26-values-from-outside.md), built, tested, documented and reviewed (2026-12-26). The announcement of the city found hasn't been tried with VoiceOver.
**Next step:** what is left of [phase 8](#phase-8-release): the example with a file upload and the review step of multi-step forms. The package is on npm since 2026-12-26, and CI publishes each new version. The oxlint plugin is done: [design](docs/superpowers/specs/2026-12-25-oxlint-plugin-design.md) and [plan](docs/superpowers/plans/2026-12-25-oxlint-plugin.md). It is on `main` since 2026-12-25. VoiceOver checks are complete in Chrome on macOS for rows (phase 6) and the optional address section (phase 7).

## Where to pick up

- All core tasks are on `main`. To verify the current branch, run `pnpm verify`.
- The public modules are the files right under `src`, such as `src/Form.ts`. `src/init.ts` makes `OmegaForm` of them.
- Review of the `core` branch, 2026-12-17: final reviewer (5 fixes, plus `__proto__`); Codex (15 findings, 11 fixed, 2 withdrawn after decision 6; F12 and F14a rejected, Codex did not review them); Poteto (PASS WITH FOLLOW UPS); chicazzotelhachiesto (removed 6 additions that came from Codex findings). Codex log: `/tmp/codex-review-chat-1797530007-66178.md`.
- Review of the `feat/form-minimo` branch, 2026-12-18: Codex, 3 rounds, 10 findings: 6 fixed, 1 withdrawn (F2), 1 partially fixed (F7, see phase 2 limits), 2 about secrets (F1 and F10) dropped with decision 6. Log: `/tmp/codex-review-chat-1797615169-30484.md`.
- Review of the `feat/oxlint-plugin` branch, 2026-12-25: final reviewer (3 fixes), chicazzotelhachiesto (2 of 11 additions removed), Poteto (PASS WITH FOLLOW UPS, all done), Codex (10 findings: 8 fixed, 2 withdrawn). Davide had `errors-before-buttons` accept `Errors` before the first field too. Codex log: `/tmp/codex-review-chat-1798230803-49497.md`.
- Review of the `feat/values-from-outside` branch, 2026-12-26: chicazzotelhachiesto (2 of 3 additions cut), Poteto (PASS after 2 fixes), Codex (4 rounds, approved, 5 findings: 4 fixed, 1 withdrawn). Codex log: `/tmp/codex-review-chat-1798288741-37867.md`.
- Review of the `docs/jsdoc` branch, 2026-12-26: chicazzotelhachiesto (1 of 3 additions kept), Poteto (PASS WITH FOLLOW UPS), Codex (3 rounds, approved, 9 findings: 8 fixed, 1 overruled by Davide: the form parts stay `readonly`). Codex log: `/tmp/codex-review-chat-1798313521-27295.md`.
- [Decision 9](#9-when-to-use-effect-ui-kit) is closed: the built-in inputs stay as they are.
- The package builds with `pnpm build` into `dist/package`. `pnpm verify:package` installs the tarball in an empty project, checks its types, renders a form and builds it with Vite.

| Phase | Deliverables | Status |
|---|---|---|
| 0. Foundation | Project, constraints, proof that the architecture holds | ✅ done |
| 1. Core | From Schema to metadata, draft, errors and labels, without UI | ✅ done, with final review, Codex, Poteto and chicazzotelhachiesto |
| 2. Minimal form | `init`, `make`, `Form`, text `Input`, `Errors`, `Status` | ✅ done |
| 3. Performance | 100-field benchmark and decision on how to share state | ✅ done |
| 4. Input | All default renderers, registry, wrapper | ✅ done |
| 5. CSS | Tokens in the Open Props style, `omega-form.css`, control states | ✅ done, on `main` |
| 5.bis. Classes set once | Tailwind-style classes on the built-in inputs, given once in `init` | ✅ done, on `main` |
| 6. Arrays and unions | Rows with stable keys, branch switching | ✅ done and reviewed, on `main` |
| 7. AutoGen | Whole form generated from the Schema | ✅ done and reviewed, on `main` |
| 7.bis. Values from outside | A clean form after saving, a field written from outside | ✅ done and reviewed, on `main` |
| 8. Release | Example, docs, JSDoc, oxlint plugin, skill, package | ⬜ |
| 9. Unsaved changes | Persistence, a warning before leaving | ⬜ after v1 |

Commands: `pnpm verify` runs everything, `pnpm bench <label>` runs the 100-field benchmark and saves `bench/results/<date>-<label>.json`, `pnpm check` type-checks, `pnpm lint` runs oxlint (effect-app rules, Effect rules from `@effect/tsgo`, formatting with `@stylistic`), `pnpm lint-fix` fixes what it can, `pnpm test` runs tests in Node and Chromium (the first time requires `pnpm exec playwright install chromium`). `pnpm lint:anti-slop` is part of `verify` since 2026-12-25, so an error there stops the CI too. It skips `bench/agent` and `bench/results`: the published results record the hashes of those scripts. The four rules on `unknown` are turned off in `src/core`, which works on the undecoded draft: the reason is in `.oxlintrc.anti-slop.json`.

## Open decisions

- [x] **1. Code to reuse.** On 2026-12-17 Davide approved adapting code from `@effect-app/vue-components`. This project is MIT. `vue-components` does not declare a license, while almost all other effect-app packages are MIT: to be confirmed with effect-app.
- [x] **2. Number field.** *Blocks `number` in phase 4.* The design requires `-` to remain visible after a failed submit. The kit's `NumberField` does not emit incomplete text and discards it on blur. Proposal: our own `<input inputmode="decimal">` with locale-aware number parsing. On 2026-12-22 Davide approved our own `<input type="text">` with the behavior of a spinbutton: ↑/↓ by `step`, Page Up/Page Down by a larger step, Home/End to the limits when there are any, and −/+ buttons that CSS can hide. Unlike the native field, the mouse wheel does not change the value: it would change it by mistake while scrolling the page. No `role="spinbutton"`, as in React Aria, whose code says VoiceOver cannot focus one: a textbox, with the limits in the `hint` linked by `aria-describedby`. The buttons stay out of the tab order, carry the field label in their name ("Increase Quantity") and `aria-controls`. Keyboard: `inputmode="numeric"` for integers, `decimal` for decimals, none where negatives are allowed, because on iPhone neither keyboard has the minus key.
- [x] **3. Git remote.** The remote is [MakhBeth/omegaform](https://github.com/MakhBeth/omegaform), public. CI and Storybook publishing live in `.github/workflows/ci.yml`.
- [x] **4. Existing features not mentioned in the design.** For each: in v1, later, or never.
  - [x] extra HTML attributes on the input: v1 (phase 4). `placeholder` too, but the oxlint plugin warns about it (`no-placeholder`, phase 8): where it is needed, a disable comment says why
  - [x] button to clear a select (`clearable`): v1 (phase 4), on `select` and `autocomplete` as today. Davide keeps it: without it they would be inconsistent
  - [x] programmatic submit (`handleSubmit`, `handleSubmitEffect` with `checkErrors`): never. On 2026-12-25 Davide chose plain HTML, a button with the `form` attribute: the story [*Submit outside*](stories/form/submit-outside.mdx)
  - [x] `clear()`, which restarts the form from the Schema's defaults, ignoring `initial`, distinct from `reset`: v1 (phase 4). It serves, for example, to write another Jira ticket after saving one
  - [x] custom rendering of a single field inside `AutoGen`: v1 (phase 7)
  - [x] custom label on a single `Input`: done in phase 2 (`Input(h, path, { label })`)
  - [x] returning to "no selection" in a nullable tagged union, which today sets the value to `null`: v1 (phase 6). The core already supports this: emptying `_tag` empties the whole union
  - [x] error summary without details (`hideErrorDetails`): never. Davide added it on 2025-11-07 in "beutify error (#553)": the summary shows only the labels. No story, test, or app uses it, and for a field not drawn on the page the summary is the only place showing its error
- [x] **8. A select is not the default.** On 2026-12-22 Davide decided that a closed list is drawn as radio buttons and a list of values as checkboxes, following Adam Silver ([select boxes are a last resort](https://adamsilver.io/articles/form-design-from-zero-to-hero-all-in-one-blog-post/)). No threshold on the number of options: for a long list, whoever writes the form asks for an autocomplete. Optional radio buttons get a × too, which extends decision 4. `date` keeps three inputs, `time` is [one text input](https://adamsilver.io/blog/designing-a-time-input/).
- [x] **5. Field with the same name in two branches.** On 2026-12-24 Davide decided: on a branch switch, a field whose type changes starts again from its initial value, and every other one keeps what people wrote. For example, from a person to a company, a `contact` that was text and becomes `{ name, phone }` starts empty, while an `email` that both have stays. Without this, the old value would remain and decoding would fail until it is changed.
- [x] **7. Latency threshold.** On 2026-12-21 Davide approved: at 100 fields, on the reference machine (M4 Pro, headless Chromium, `pnpm bench`), p95 from event to DOM within 2 ms while typing and with errors on show. That is about two and a half times the worst p95 measured (0.75 ms), and a device eight times slower would still stay within one frame (16 ms). The 1000-field numbers are a reference, with no threshold. Decodes keep their own rule, checked by tests: none while no error is on show, one per edit while one is.
- [x] **6. Secrets in the draft.** On 2026-12-17 Davide decided that secrets live in plain text in the draft, like the rest of the form. `Redacted` is created only during decoding, and error messages still never show the value. On 2026-12-18 he added that what reaches the frontend is not secret: a `Redacted` field is shown as plain text and no review should ask to hide it.

### 9. When to use Effect UI Kit

- [x] On 2026-12-25 Davide decided to keep the inputs as they are, after a throwaway trial that drew as many of them as possible with the kit (Effect 4.2.1, Chromium, no screen reader).

With the kit's number, date and time fields, a form can send something other than what people wrote:

| What people do | OmegaForm | Kit |
| --- | --- | --- |
| Type `-` over `5`, then Enter | "Enter a number" | Shows `-`, sends `5` |
| Type `1,5`, with `.` as the separator | Sends `1.5` | Sends `1` |
| Change 4 March to 31 February, then save | "Enter a day from 1 to 28" | Goes back to 4 March and sends it |
| Leave the year out of an optional date, then save | "Enter the year" | Empties the date and sends `null` |
| Type `9pm` over `09:30`, then save | Sends `21:00` | Sends `09:30` (24-hour format) |

With everything on the kit, the benchmark page goes from 136 to 158 kB gzipped and 100 fields mount in 17.2 ms instead of 14.5. Typing takes the same time.

| Component | Choice | Why |
| --- | --- | --- |
| `NumberField`, `DateField`, `TimeField` | Keep ours | See the table above. |
| `Checkbox`, `CheckboxGroup`, `RadioGroup` | Keep native | On the kit's buttons Enter no longer submits the form, and the mark has to be drawn by hand. `CheckboxGroup` would help with a "Select all" in a mixed state. |
| `Select` (single) | Keep native | People can use their phone's built-in picker and the blank option. |
| `Select` (multiple), `Combobox` | Keep the kit | Already in use for the popup and the keyboard. |
| `Input`, `Button` | Keep native | The kit changes nothing for people. |
| `Field` | Keep ours | It makes each error a `role="alert"` next to the summary, and doesn't return the ids that a control inside a component needs. |
| `Fieldset` | Keep native | Its id takes the place of ours, so "Remove Address" is read as "Remove". Fixing that adds nothing for people. |
| `Form` | Keep ours, not tried | It focuses the first invalid field, OmegaForm the summary. `FormFocusInvalid` stays for forms without one. |
| `Slider` | Kit for intervals only | Two handles let people adjust both ends. For one value it has no empty state. |
| `FileDrop` | Kit for the upload example | It supports drag and drop and a keyboard-accessible file picker. |
| `SortableList` | Kit if we add row reordering | It supports dragging and keyboard controls and can keep focus on the moved row. |
| `Calendar` | Kit for a calendar renderer | The [custom renderer example](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-customization-effect-ui--docs) already uses its month view and keyboard navigation. |

Keep the order of the options when saving checkbox values. With options A, B and C, ticking C then A gives `[A, C]` in OmegaForm. In Effect 4.2.1, `CheckboxGroup` appends each new selection and emits `[C, A]`. A renderer using the kit would still need to restore option order so clearing and reselecting a value leaves the draft unchanged.

## What we already know

| Check on `effect` 4.2.1 | Result |
|---|---|
| A `Form` generated from a generic Schema compiles with `strict` and `exactOptionalPropertyTypes` | ✅ |
| `Input` writes into `Form`, submit emits the decoded value (string → `Date`) | ✅ |
| An invalid draft emits nothing and stays as is | ✅ |
| Two forms on the same page stay separate | ✅ |
| An `Input` without its `Form`, or inside the `Form` of another Schema, fails to compile | ✅ |
| **A change re-renders only the touched field** | ✅ since phase 3: the 100 `Input` readers still run, but only the changed field draws again |

The last row was risk #1 of the design. Phase 3 measured it in a browser: see [Phase 3](#phase-3-performance).

## Phase 0. Foundation

- [x] TypeScript project with `effect` pinned to `4.2.1`, sole runtime dependency
- [x] `strict` and `exactOptionalPropertyTypes` enabled
- [x] Architecture proofs as tests: [behavior](test/foundation/generatedForm.test.ts) and [types](test/foundation/generatedForm.types.ts)
- [x] Local git repository
- [x] CI running `pnpm verify` (decision 3)

## Phase 1. Core

No imports from `effect/ui`. Each item comes with its tests. Details in the [plan](docs/superpowers/plans/2026-12-17-core.md).

- [x] `path`: `Path` and `At` types, `has`, `get`, `set`, `remove`, up to 6 segments
- [x] `meta`: field type, `required`, limits, `Literals` options
- [x] `meta`: tree of nodes, so two unions with the same tags no longer collide
- [x] `draft`: defaults, nullable structs, `PendingNumber`, candidate preparation
- [x] `draft`: emptied field → `null`, `undefined`, absent key, or empty value
- [x] `meta`: `secret` instead of `redacted`, with `wrapped` and `label`
- [x] `validate`: decoded value or errors by path, with the existing translation keys
- [x] `validate`: select messages without rebuilding AST nodes
- [x] `label`: the five rules in order, indices stripped from keys
- [x] `state`: `change`, `submit`, `reset`, rows, `isDirty`, server errors hidden after an edit
- [x] `Redacted`: accept the typed string (draft)
- [x] `Redacted`: decode it with the right messages

Vue tests already translated: `Meta`, `OptionalKey`, `EmailFormatDetection`, `TaggedUnionNested`, `TaggedUnionRequired`, `TaggedUnionRoot`, `Defaults` (except `defaultValuesPriority`), `Defaults.values`, `NullableFieldInitialization`, `NullableNestedStructValidation`, `EmptyStringValidation`, `TransformationSchema`, `RedactedMeta`, `DecodeTransformFallback`, `TransformedStruct`, `DateValidation`, `CustomFilterFieldSchema`, `SelectMultipleLocalization`.

No core tests remain to be translated. `DefaultValuesPriority` only tests TanStack's `deepMerge` and stays out, along with the `defaultValuesPriority` options of `Defaults`.

Minor items deferred from the core reviews, to revisit when needed:

- An annotation written before `.check()` is lost: `String.annotate({ title }).check(...)` does not produce a label, and `format: "email"` before a check does not produce the email message. This is in `meta`.
- A failing union produces one message per member, even duplicates on the same path.
- `NullOr(Literals)` loses its option list.
- `clear` on an already-empty field inside a `null` struct creates the struct, causing errors on required siblings.
- `readable("URL")` gives `U R L`.
- A custom check without a message loses Effect's `expected` description, which could become a parameter to `validation.not_a_valid`.
- A partial constructor default is ignored instead of being completed with nested defaults the way `make` does.
- A mixed union like `Union([Redacted(String), Int])` is described by its first member: a `3` gets wrapped in a `Redacted` and fails to decode. Similarly, `Union([Literal(""), Password])` starts as a select with no value, and leaving the field empty yields "Enter a value". Putting `Password` first works.
- `validatorFor` uses `decodeUnknownResult`: a Schema with an async check (out of scope for v1) makes the validator throw instead of returning an error. `decodeUnknownExit` would keep it in an `Exit`, though we would need to decide which error to show.

Intended differences from today:

- `DateFromString` is recognized as a date; today it shows up as a string.
- A string is required whenever the Schema rejects the empty string, so also with a pattern, a UUID, or a filter; today only `minLength` counts.
- A `Redacted` holding a struct, an array, or a union of structs is a single value, with no inner fields.
- A date is required even when encoded as a string.
- Fields inside `optionalKey(Struct)` stay required according to their type, as already happens with `optional` and `NullOr`.
- With multiple checks on the same field, the strictest limit wins; today the last one written wins.
- A union starts with the fields of a single branch; today it receives all of them.
- A constructor default enters the draft encoded: `FiniteFromString` with `1000` gives `"1000"`, today `1000`.
- Emptying a number, a date, a select, or an `optional` field removes the key, so the draft returns equal to its starting value. Today an `optional` field becomes `undefined`. An `optionalKey(NullOr(...))` becomes `null` instead, because there `null` asks to clear the value whereas an absent key does not. An array row becomes `undefined`, so subsequent rows do not shift.
- An array without fixed rows starts from `[]` and returns to `[]` when emptied, including a multiple select. Today it stays absent and the form cannot be submitted until a row is added.
- Writing a whole struct, row, or list at once completes it just as at startup.
- An error on a secret does not expose the value: `actualValue` is `"<redacted>"`. Today the typed number appears in the message.
- Changing or emptying the `_tag` of a union counts as editing the whole union: server errors on its fields disappear until the next submit.
- Rewriting the same value, even in a secret, or emptying an already-empty field does not count as an edit.
- A hand-written check without a message gives `validation.not_a_valid`. Today Effect's English message appears, e.g. `Expected a string matching the pattern @`.
- A select without a value gives `validation.empty`; with an out-of-list value, including `undefined`, it lists the options as today.
- `isBetweenLength` produces the min and max length messages; today Effect's English message appears.
- An email is recognized from `format: "email"` written on the value, on the key, or on the union, as `meta` already does. Today it requires `S.Email` from effect-app.
- An error inside a secret is reported on the secret's path, even when the secret holds a struct.
- `reset` assigns fresh keys to the starting rows and clears the submitted flag.
- The fallback label uses the last segment of the path without indices: `address.city` gives `City`, `users.0.name` gives `Name`, `tags.2` gives `Tags`. Today `Address.city`.
- A decoding default enters as the Schema re-encodes it: `withDecodingDefault("2024-01-01")` on `DateFromString` gives `"2024-01-01T00:00:00.000Z"`.
- Recursive Schemas work.

## Phase 2. Minimal form

Details in the [plan](docs/superpowers/plans/2026-12-18-minimal-form.md).

- [x] `OmegaForm.init` and `form.make`, then `OmegaForm.make` and `form.extend` (2026-12-27)
- [x] `Form`: `root`, `field`, `submit`, `reset`, `values`, `isDirty`, `isValid`, `submitted`
- [x] `initial` and reactive `trans` props (`Form` accepts a `Trans` function or typed `Messages` dictionary, merged over `init`'s `trans`; validation issues stay language-independent so switching locale updates labels, `(optional)`, summary, status, and visible errors without losing the draft). Saving via `save` in `make`, which can fail with `Rejected`. While saving: inputs disabled, loading submit button with `aria-disabled` but still focusable, status announced by `Status`, focus never lost
- [x] `Input` with the text renderer only and compiler-checked paths, rejecting paths whose `At` is `never`
- [x] `Errors`: rendered fields, unrendered fields, general errors
- [x] Validate on submit. No validation on focus or initial typing, even with a reader of `isValid`. Focus preserves the message
- [x] After a Schema error, revalidate on value change while visible errors remain. Update only already-shown messages, including those that depend on other fields. At most one full decode per revision
- [x] Hide server errors when the affected value changes. On reset, restore initial values and clear errors and submit attempts
- [x] On blur, validate only an edited field that drives the UI, such as a filter or a branch. Avoid showing errors on other fields
- [x] Connect the visible label (sentence case, `(optional)` on optional fields via `trans`) and text error to the control. Error summary links (`<a href="#id">`) jump to each control. Test submit via Enter and focus on the summary, or on the first invalid field if there is no summary

Vue tests already translated: `SubmitErrorClear`, `UnregisteredFieldError`, `GeneralErrors`, `IndexedInputErrors`, `InputReactivity`. From `SubmitEffect`: delivering the decoded value and in-flight saving. The rest is about `handleSubmitEffect`, left out by decision 4.

Known limits:

- Effect runs a filter on the whole struct only when all fields are valid. If two differing passwords are already reported and the first is made too short, the mismatch message disappears and returns on the next submit.
- Effect UI stops a command when the component that issued it unmounts: if the page is closed or `key` changes while saving, `save` is interrupted. In Vue it continued. Whoever needs that omits `save` and saves from a component that stays mounted, using `Submitted`.
- `save` lives at module level and does not see the props of the form's caller. Put an `id` in the Schema and `initial`, without rendering it.
- `save` must end in a success or `Rejected`. If it is interrupted without answering, the form stays in saving state: Effect UI does not report command interrupts. Turn timeouts into `Rejected`.
- The `values` of the `view` can be missing, without the type saying so, when the root is an opaque type built with `Schema.declare`. Such a form has no fields to render.
- A field named `contains` crashes Effect UI 4.2.1 when the form unmounts (`node.contains is not a function`). To be reported to Effect.
- Rendering the button without the `submit` part loses focus after Enter.
- The `field` part is computed during render and cannot register the field. In the summary that field appears as plain text, without a link; focus after a failed submit still lands on the summary or the first invalid field.
- A general server error appears only in the summary: a form without a summary does not show it and does not move focus.
- Every edit re-rendered all `Input`s: phase 3 measured it and fixed it.

## Phase 3. Performance

Before writing the other renderers.

- [x] Browser benchmark per the [design](docs/superpowers/specs/2026-12-16-omegaform-effect-ui-design.md#initial-100-field-benchmark), with results saved in [`bench/results`](bench/results)
- [x] Re-render only changed fields: `Input` reads the form and hands plain props to a `Control`, which Effect UI skips when they are equal
- [x] Each field finds its errors through an index by path, and the summary its fields: with every error on show, the work no longer grows with fields times errors
- [x] Cover an error that depends on another field: [`hundred.test.ts`](test/ui/hundred.test.ts) counts decodes and drawn fields with 102 readers, and a field whose label comes from another one
- [x] Set the latency threshold based on the collected data (decision 7)

Effect UI 4.2.1 marks every reader of a provider dirty when its shared value changes (`internal/sharedRun.ts`), with no per-reader selection. `select` exists only for keys with members, like `UiAtom.family`'s, which would move the form state into Atoms. Splitting `Input` was enough: its readers still run on every edit, but they only compute the field's props.

`pnpm bench <label> [fields]`: production build, Chromium headless and cross-origin isolated, M4 Pro, Effect 4.2.1. Empty string fields of at least one character, a summary, an `isValid` reader. After 20 warmup edits, 100 edits alternating `"a"` and `""` in `f0`, 10 page loads per phase. Views are counted on a separate load, through `Renderer.slowPhases`. Event → DOM, median / p95; `main` is the code before phase 3.

| Fields | Phase | `main` | Now | Decodes per edit | Views per edit, now |
|---|---|---|---|---|---|
| 100 | Mount | 11 ms | 11 ms | | |
| 100 | Typing | 0.31 / 0.43 ms | 0.19 / 0.28 ms | 0 | 100 `Input`, 1 `Control` |
| 100 | With errors | 0.80 / 1.04 ms | 0.54 / 0.75 ms | 1 | 100 `Input`, 1 `Control` |
| 1000 | Mount | 128 ms | 126 ms | | |
| 1000 | Typing | 2.87 / 3.35 ms | 1.67 / 1.93 ms | 0 | 1000 `Input`, 1 `Control` |
| 1000 | With errors | 17.65 / 19.92 ms | 5.06 / 5.49 ms | 1 | 1000 `Input`, 1 `Control` |

The submit decodes once. With errors on show, about 2 ms of the 5 at 1000 fields are the decode, outside the flush. CPU throttling through Chrome DevTools is left out: it pauses the thread at intervals, so short tasks run at full speed and only the p95 changes.

Known limits:

- Every edit still runs every `Input` and the `Errors` summary, since every reader of the form runs again. It grows linearly: 1.7 ms at 1000 fields on an M4 Pro. Beyond that, `select` from Effect UI or a virtualized list.
- Mounting 1000 fields takes 126 ms in one task, as on `main`: it is Effect UI mounting 2000 components. Each `Input` draws twice, because the reports it sends the form change the shared value; that second pass costs about 2 ms.
- `Input(h, name)` with a `name` typed as the union of 1000 paths stops TypeScript with TS2589. Literal paths compile, even on a 1000-field Schema.

## Phase 4. Input

Four plans, each ending in working, tested software:

| Plan | What | Status |
|---|---|---|
| [4.1](docs/superpowers/plans/2026-12-22-inputs-registry.md) | Registry, renderer contract, text inputs, `hint`, `attrs`, `clear` | ✅ done |
| [4.2](docs/superpowers/plans/2026-12-22-inputs-number.md) | `number` and `range` | ✅ done |
| [4.3](docs/superpowers/plans/2026-12-22-inputs-choices.md) | `boolean`, `radio`, `select`, `autocomplete` and their multiple forms | ✅ done |
| [4.4](docs/superpowers/plans/2026-12-23-inputs-date-time.md) | `date` and `time` | ✅ done |

### Plan 4.1: registry and text inputs

- [x] Registry: `renderer<V>`, new types and overrides of built-ins. `init` accepts `inputs`, `wrapper`, and `errors`
- [x] Renderers draw from their props only, as `Control` does since phase 3: one that read the form would draw again on every edit
- [x] Field/renderer compatibility, with the `@ts-expect-error` cases from the design
- [x] `string`, `email`, `password`, `textarea`, `unknown`
- [x] `tel`, `url`, `color`, `search`
- [x] Persistent text on `Input` in place of `placeholder`, linked via `aria-describedby` with any error between them: `hint` above the control for requirements, `tip` below it for advice (Davide, 2026-12-22)
- [x] Extra HTML attributes through `Input`'s options, `placeholder` included (decision 4). Checked when compiling: a closed list of names (`aria-*` included, `data-*` free), the platform's values (`autocomplete` tokens, `inputmode`…), `id`, `name` and `value` refused. What else OmegaForm sets can be overridden, with an oxlint warning (phase 8); `aria-describedby` joins OmegaForm's ids
- [x] Never emit HTML `maxlength` from `StringMeta.maxLength` (validate on submit or show a character count instead)
- [x] `clear` part on the form (decision 4): restarts from the Schema's defaults, ignoring `initial`, like a new form. The baseline moves too, so a later `reset` stays on the defaults; errors and submit attempts go
- [x] Unknown kind: text input and console warning
- [x] Replaceable `wrapper`: label, hint, error and tip around the control. The stylesheet comes in phase 5
- [x] `aria-invalid` and `aria-describedby` on the text inputs and on a custom renderer
- [x] Keyboard only: the text inputs, a radio group from a custom renderer, the summary links and submit ([`keyboard.browser.test.ts`](test/ui/keyboard.browser.test.ts))
- [x] Enter inserts a newline in textareas
- [x] HTML `autocomplete` tokens where applicable. Per-field configurable defaults with `autocapitalize="none"`, `autocorrect="off"`, and `spellcheck="false"`

Tests translated: `InputRegistry`, `InputAttributes`, `createUseFormWithCustomInput`.

Known limits:

- An empty `color` shows black, since the native control can't be empty, so it looks filled.
- `Input` refuses `Redacted(NullOr(String))`, while `NullOr(Redacted(String))` works.
- A custom `wrapper` must leave the control under the same parent, or it loses the focus. OmegaForm gives it the key that keeps it when the hint or error comes and goes.

### Plan 4.2: `number` and `range`

- [x] `number` (decision 2) accepts `.` and `,` and preserves text on blur and after a failed submit. Avoid forced formatting and blocking while typing
- [x] `number` keys and −/+ buttons as in decision 2. A value changed by the buttons is announced
- [x] −/+ buttons: `data-omega-form="step"`, so that CSS can find and hide them, and one joined control in the stories, with − and + on the right
- [x] Opt-in `range` (with its story/docs warning to avoid sliders in favor of numeric inputs or checkboxes/radios)
- [x] What depends on another field, such as a minimum, reaches the renderer through `Input`'s options (decision 4)

Tests translated: `DecimalSeparatorInput`.

Known limits:

- `1,234` pasted as thousands reads as 1.234.
- An empty `range` shows its thumb in the middle. Screen readers announce that middle value, and picking exactly it takes two moves.
- The browser moves a slider's thumb to a value within its limits and on its step, while the text next to it shows the real one.
- A number past 2^53 loses digits in the value, not on screen.

### Plan 4.3: choices

- [x] Checkbox for `boolean` (no `switch` renderer; prefer Yes/No radio buttons when an explicit choice matters)
- [x] `radio`, the default for a closed list, with a × when the field is optional, and `checkboxes`, the default for a list of values (decision 8)
- [x] `select`, `multiple`, `autocomplete`, `autocompletemultiple`, with options derived from the Schema
- [x] `Input` accepts an array of values, such as `ReadonlyArray<string>`, for `multiple` and for custom renderers
- [x] × to clear `select` and `autocomplete` (decision 4): a `<button type="button">` whose name includes the field label, focus back to the control afterwards
- [x] Enter that confirms a suggestion does not submit the form

Known limits:

- `Schema.Boolean` starts at `false`, so its radio buttons start on "No". `Schema.Literals([true, false])` starts without an answer.
- An error that lists the choices ("Choose from IT, DE") uses the values, not the labels passed in `options`. It takes a value from outside the form to see it.
- A field of any text with `options` accepts a value that isn't among them, if `initial` has one: the schema decides what is valid.
- Text in an autocomplete that matches no option goes when people leave the field.
- Clicking a button below right after typing a whole option in `autocompletemultiple` picks it, but if the new chip takes another line the button moves and the click is lost: people click again.
- An option whose value is `""` gives `null` on a text field that accepts it, as typing nothing does. In a list of literals `""` is kept.
- `Input` refuses tuples: their length is fixed, and choosing from a list doesn't keep it.
- `options` with a wrong value is reported on the path of the field, not on the option: checking it there stops TypeScript on a 1000-field schema.
- `multiple` and the autocompletes need CSS for their popup, which the browser otherwise draws with its own box: it is in `omega-form.css`.

### Plan 4.4: `date` and `time`

- [x] `date`: 3 separate inputs (Day / Month / Year), not the native `type="date"`
- [x] `time`: one text input that accepts many formats, not the native `type="time"` (decision 8). On leaving the field, the time understood shows next to it when the text says it another way (Davide, 2026-12-23)
- [x] A date or a time that is incomplete or doesn't exist never leaves the form once typed. In a `DateFromString` neither does one from `initial`, except in the cases below. On a plain string, an `initial` nobody edits is the schema's to judge

Known limits:

- Left out for now: month names (`march`), another order of the parts, a whole date pasted into Day, 12-hour display.
- In a struct, a list or an `OptionFromNullOr` with a decoding default (`withDecodingDefault`, `withDecodingDefaultKey`), with `encodeKeys`, or with a default on the string before `decodeTo(DateFromString)`, a `DateFromString` keeps the text input and Effect's reading of it, which turns 31 February into 2 or 3 March. That is how JavaScript reads dates, and we don't correct it there (Davide, 2026-12-23).
- Enter submits `2` as `02:00` without showing it first: fine as it is (Davide, 2026-12-23).
- A reset keeps text that says the initial value another way, such as `05` for 5. The value is right.
- A union that mixes structs, dates and other text may refuse text that one of its members accepts.
- `initial: ""` on a required date asks for the day, the month and the year instead of "Enter a value".
- Editing a date that came with a time loses the time: the field writes the date only. While it is kept, a limit on the same day at midnight refuses a date that looks right, until people type it again.
- A year before 1000 is typed with its zeros, such as `0850`.
- A `DateFromString` in a union with other text, or with a format of its own, keeps the text input.
- An `initial` with a space before the time, such as `2024-01-05 10:30`, isn't read as a date: it shows whole in Day and is refused.

### In each of 4.2–4.4

- [x] `aria-invalid` and `aria-describedby` on every new control, and every interactive element reachable with the keyboard only
- [x] Enter confirming an IME composition does not submit the form: text inputs and `number` ([`number.browser.test.ts`](test/ui/number.browser.test.ts))
- [x] The same for the autocompletes ([`choice.browser.test.ts`](test/ui/choice.browser.test.ts))
- [x] The same for the date and the time ([`date.browser.test.ts`](test/ui/date.browser.test.ts))

## Phase 5. CSS

Right after the inputs, before arrays, unions and AutoGen: those phases style their new parts (rows, add and remove buttons, sections) with the tokens defined here.

The default DOM has two extra divs: the wrapper puts the control in its own, and the summary's content sits in one inside the `role="alert"` container. CSS can't treat label, control and error as direct siblings, nor the summary's title as a direct child of the container.

- [x] Tokens as CSS custom properties, in the style of Open Props: sizes, spacing, radii, fonts, colors and borders. Our own, so `effect` stays the only dependency. An app overrides them on `:root` or on a container, and the rules of `omega-form.css` read only tokens
- [x] Optional `omega-form.css`: input height ≥ 44px; input widths sized to the expected content length, e.g. from `maxLength` when present, instead of making every input `width: 100%`
- [x] Distinguishable default, hover, focus, filled, and error states, with visible focus on every interactive element
- [x] `number` −/+ buttons placed by `--omega-step`: `near` by default, `split`, `stacked` or `none`, read with style queries. `none` hides them, also from screen readers, and the keys keep working (decision 2)
- [x] The section [*Styling*](stories/styling): basics, custom theme, rules, parts, frameworks (Tailwind 4, shadcn/ui, Bootstrap 5, CSS Modules) and Vite, with examples to copy

Known limits:

- An app that sets `--omega-speed` to something other than `0` outside `prefers-reduced-motion: no-preference` overrides reduced motion.
- An app's reset outside a layer wins over the stylesheet.
- In a dark app without `color-scheme`, the controls stay light, and tips and errors may lack contrast on the page.
- Vite's default build rewrites `light-dark()`: without a `color-scheme` on `:root`, in the app's CSS, forms lose their colours. The page [*Vite*](stories/styling/vite.mdx) asks for `build.cssTarget`.
- The error under a field opens only in Chromium. Elsewhere it fades in.
- In the high contrast of Windows, the error line of groups, checkboxes and ranges disappears.
- Without style queries, `--omega-step` stays `near`. Without `light-dark()`, our colours are missing.
- The zoom of iOS isn't covered by a test. Tried on an iPhone on 2026-12-24: none at 100%. With Safari's own zoom under 100%, a text of 16px shows smaller, and iOS zooms.

Reviews of the code, 2026-12-24: chicazzotelhachiesto (4 of 6 additions removed or simplified); Poteto (CHANGES REQUIRED, 7 findings, all fixed); Codex (5 findings, all fixed, approved). Codex log: `/tmp/codex-review-chat-1798104613-39902.md`.

## Phase 5.bis. Classes set once

For an app that styles with classes, as with Tailwind: `OmegaForm.init({ classes })` puts them on everything OmegaForm draws, and every form made with that `form` has them.

- [x] `classes` in `init`, with the values of `data-omega-form` as keys, plus `number-input` and `chips-input`. A class on one element replaces the shared one
- [x] A name for the parts that had none: `choice`, `check`, `slider`, `date-label`, `option`, `empty`, `chip-remove`, `range-value`, `date-part`, `clearable`, `arrow`, `option-check`
- [x] The checkbox of `boolean` goes through `wrapper`, which gets `labelBeside: true` and draws the label after it
- [x] The page [*Classes*](stories/styling/classes.mdx), always in beta, with an example for every point. The Tailwind ones were tried in a project outside the repository, without `omega-form.css`

**Decided by Davide on 2026-12-24:** the factory, `init`, is the way to set OmegaForm up once. The names of the parts can change, because the feature is always in beta. For a look that changes while the app runs, the classes stay and an attribute above them changes: no shared key.

**Decided by Davide on 2026-12-27:** `OmegaForm.make` creates a form that shares nothing, `init` the base that forms share, and `extend` on a base another one with more. There is no `OmegaForm.extend`: without a base there is nothing to extend. `trans` can follow a provider of the app, `{ from, texts }`: unlike the shared key turned down for the classes, a forgotten provider doesn't compile.

Reviews of the code, 2026-12-24: chicazzotelhachiesto (2 additions, both kept: `f.classes` for custom renderers and the type `OmegaForm.Classes`); Poteto (CHANGES REQUIRED, 4 findings, all fixed: three on the tests, one on the README); Codex (4 findings, all fixed, approved). Codex log: `/tmp/codex-review-chat-1798123838-86335.md`. The checkbox in the wrapper and the last five names came after: Codex again (2 findings, fixed, approved). Log: `/tmp/codex-review-chat-1798124750-96586.md`.

## Phase 6. Arrays and unions

Details in the [plan](docs/superpowers/plans/2026-12-24-arrays-unions.md) and the [design](docs/superpowers/specs/2026-12-24-arrays-unions-design.md).

- [x] `array(path)`: `rows`, `error` and `add`, and for each row `root`, `title` and `remove`, with stable keys. "Add another" goes under the rows, above the submit button
- [x] Wording for rows: "Add at least 2", "Add 1 more. You need at least 2", "Remove 1. You can have up to 5". "Choose at least 2" stays for options
- [x] Removing a row does not shift a renderer's local state, the focus or the errors onto the neighboring row
- [x] The focus after adding and removing, and "Row 2 removed, 2 left" from `Status`
- [x] The summary says the row: "Name (row 2)"
- [x] `tag(path)` and branch switching, preserving values from the previous branch, except those of a field that changes type (decision 5)
- [x] Root, nested, and nullable unions
- [x] In a nullable union, the × of the tag's radio buttons returns to `null` (decisions 4 and 8)
- [x] `row`, `row-title`, `row-remove` and `row-add` in `omega-form.css` and in `classes`
- [x] The pages [*Arrays*](stories/rows/arrays.mdx) and [*Unions*](stories/rows/unions.mdx), looked at in light and dark, at 320px
- [x] VoiceOver captions in `Team` (2026-12-25). Adding a person focused "Name" in the "Person 2" group. Removing that row focused "Person 1: Ada", then VoiceOver announced "Row 2 removed, 1 left".
- [x] Davide listened to VoiceOver as a row was added and removed in `Team`.

Tests translated: `TaggedUnionBehavior`, `IntersectionError`, `TaggedUnionLegacyWarning`.

At 100 fields the p95 is 0.40 ms while typing and 0.98 ms with errors on show, within the 2 ms of decision 7: `bench/results/2026-12-24-rows.json`.

Known limits:

- `Input(h, "delivery.address")` compiles when `address` is text in at least one branch. Drawn outside `Match.tag`, on a branch where it is a struct it shows an empty text input. The oxlint rule `branch-input-in-match` (phase 8) refuses it.
- The same text field drawn with `kind: "time"` in one branch and as plain text in the other keeps an unfinished `14:` on a switch: the text input looks empty, and the submit says "Enter a time like 14:30". The core doesn't know the `kind`. Typing in the field, or two names, avoids it.
- A union told apart by another field, such as `first`, keeps every value on a switch, also one whose type changes: decision 5 follows `_tag`.
- Effect checks the length of a list only when its rows are valid. With 1 empty row out of 2, the first submit says "Enter a value", and the next one "Add 1 more".
- A field called `#1` isn't drawn: a `#` and a number stand for a row.
- A list drawn without `add` gets a link in the summary that goes nowhere. The types can't refuse it: what a view requires only adds up, so they can't say that `add` is missing. The oxlint rule `require-add-with-rows` (phase 8) warns about it.

Reviews of the code, 2026-12-24: final reviewer (3 important findings and one page, fixed; 4 minor ones, fixed after Poteto); chicazzotelhachiesto (3 additions, all kept: an optional list goes back to `null` with its last row, one click is enough on the row buttons, a struct that stays on a switch gets the fields it lacks); Poteto (CHANGES REQUIRED, 9 findings: 7 fixed, the one on `#1` is a known limit, the one on the new keys of a completed list follows from what Davide kept); Codex (5 findings, all fixed, approved). Codex log: `/tmp/codex-review-chat-1798145079-99881.md`.

## Phase 7. AutoGen

Details in the [plan](docs/superpowers/plans/2026-12-24-autogen.md) and the [design](docs/superpowers/specs/2026-12-24-autogen-design.md).

- [x] `pick`, `omit`, `order`, `labelMap`. `sort` and `filterMap` after v1, if someone brings a case
- [x] Arrays with add/remove, unions with radio buttons for the tag
- [x] Render nested structs and unions as sibling sections rather than nested `<fieldset>` elements
- [x] Same label rules as `Input`
- [x] Custom rendering of a single field with `draw` (decision 4)
- [x] A recursive Schema stops before it draws a struct inside itself
- [x] An optional struct opens with "Add" and goes with "Remove"
- [x] A field left out without a value stops the submit
- [x] `section`, `section-title`, `section-add`, `section-remove` and `list-title` in `omega-form.css` and in `classes`
- [x] The pages of [*AutoGen*](stories/autogen), looked at in light and dark, at 320px and at full width, with the keyboard
- [x] VoiceOver captions in `Optional` (2026-12-25). Adding the address focused "Street" and VoiceOver identified the "Address" group. Removing it returned focus to "Add Address", announced as a button.
- [x] Davide listened to VoiceOver as the address section was added, navigated and removed in `Optional`.

Test translated: `OmegaAutoGen`, except `sort`.

`pnpm bench autogen 100 auto` draws the 100 fields with `AutoGen`, `pnpm bench rows-again` with an `Input` each, both on 2026-12-25. Event → DOM, median / p95, all within the 2 ms of decision 7:

| 100 fields | Mount | Typing | With errors | Results |
|---|---|---|---|---|
| `Input` | 14.66 / 14.91 ms | 0.34 / 0.50 ms | 0.81 / 1.08 ms | `bench/results/2026-12-25-rows-again.json` |
| `AutoGen` | 14.55 / 15.34 ms | 0.43 / 0.57 ms | 0.88 / 1.15 ms | `bench/results/2026-12-25-autogen.json` |

Known limits:

- Two `AutoGen` in one form are told apart by the first name in `pick`, or by having none. `omit: ["a", "b"]` beside `omit: ["c", "d"]` fails when the form opens: use `pick: ["c", "d"]` in one of the two. If that first name changes while people type, as in `pick: values.a === "" ? ["a"] : ["b", "a"]`, the fields are created again and lose the focus.
- Two `AutoGen` that split one optional struct, `address.street` in one and `address.city` in the other, both draw "Add Address". Give the whole `address` to one.
- Two `AutoGen` that split the fields of one list, `pick: ["people.a"]` in one and `omit: ["people.a"]` in the other, both draw its rows and its "Add another", with the same id, and the focus goes to the first. Give the whole `people` to one.
- Two `AutoGen` with different labels for one name, `labelMap: { people: "Employees" }` in the one that draws `people` and `labelMap: { people: "Clients" }` in the one after it: the summary says "Clients". It takes the last one.
- A struct key that is a number, `Schema.Struct({ "2025": Schema.String, name: Schema.String })`, is read as the number of a row, so no option can name it. `pick: ["name"]` leaves it out, and the submit stops without a `"2025"` in `initial`. `omit` can't take it off the page.
- The `field` and `array` parts can't tell the form that they are on the page. With `omit: ["id"]`, `field("id")` and no `id` in `initial`, an empty `id` stops the submit. `draw: { id: (path) => … }` in place of `omit` avoids it.
- `initial: { id: "42" }`, with `id` in `omit` and drawn by the `field` part, then emptied by hand: it counts as missing. With `initial: { id: "" }`, written and erased, it still counts as given.
- A list in `omit` drawn by the `array` part, when it is `Schema.optional` or `Schema.NullOr`, or has a default: a row added and left empty is saved, `{ links: [""] }`. `Schema.NonEmptyString` in the list refuses the empty row.
- A list `AutoGen` can't draw, such as `things: Schema.Array(Schema.Unknown).check(Schema.isMinLength(1))`: when it is too short, the link of the summary leads nowhere. `draw: { things: () => … }`, with the `add` of the `array` part, gives it a target. A list in `omit` never has a link, even when the page draws it by hand.
- A decoding default comes back when people empty a nullable text, list or union that has one. With `note: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed("Hi")))`, an emptied Note is saved as "Hi". It was so before `AutoGen`; an optional struct goes to `null` instead.
- `address: Home.pipe(Schema.withDecodingDefault(…))` with `initial: { address: undefined }`: the section opens empty, and saved untouched it gives the default.
- A field named as something every JavaScript object has, such as `constructor` or `toString`, stops `AutoGen` when the form opens. `Input` draws it.
- A default with `{ encodingStrategy: "omit" }` shows from the start on a struct whose fields read as they are written. With a transformation in it, such as `Schema.FiniteFromString`, and on a text, a list or a union, its value isn't on the page: left untouched, it can still be saved. Without `encodingStrategy` it shows.
- `_tag: Schema.Literal("A")` without a default, in a struct outside a union, is neither drawn nor warned about, and the form can't be submitted. Use `_tag: Schema.tag("A")`, which fills itself.
- After a stopped submit, a missing field that the page starts drawing leaves `isValid` at `false` until the next edit. With `omit: showId ? [] : ["id"]`, the error goes when `showId` turns `true`, and `isValid` changes when people type.
- A default that fails counts as given on a field left out. `Schema.String.check(Schema.isMaxLength(1))` with the default `"42"` starts from `""`, and saves it. The Schema is what to fix.
- `Schema.Array(Schema.NullOr(Address))` with `initial: { stops: [null] }`: the row is drawn as if the struct were there, with an empty Street and City. Untouched, it is saved as `null`.
- `AutoGen` ignores the translation `general.fields.pet._tag` of a union in a named field, and uses the label of the union, `general.fields.pet`. `Input(h, "pet._tag")` reads it.
- The `title` of a row isn't translated: with `.annotate({ title: "Person" })` and `"general.fields.people": "Persone"` the row is still "Person 1". Without the `title` it is "Persone 1".
- Two functions of one `draw` that need two different services want them written down: `Form.AutoGen<Message, SearchCity | SearchPerson>(h, { draw: … })`. With one service, or none, TypeScript finds it alone.

Review of the plan, 2026-12-24: Codex, 3 rounds, 12 findings: 11 fixed, 1 (F4, a default that fails) written as a known limit; approved. Codex log: `/tmp/codex-review-chat-1798151268-98577.md`.

Reviews of the code, 2026-12-25: chicazzotelhachiesto (7 additions: 5 kept, 2 simplified); Poteto (PASS WITH FOLLOW UPS, 3 minor findings, written as known limits); Codex (3 rounds, 9 findings: 6 fixed, 3 withdrawn and written as known limits; approved). Codex log: `/tmp/codex-review-chat-1798204709-38067.md`.

## Phase 7.bis. Values from outside

The two gaps with today's OmegaForm that come before the release (Davide, 2026-12-25). [Design](docs/superpowers/specs/2026-12-26-values-from-outside-design.md) from 2026-12-26.

- [x] A clean form after saving, as `preventWindowExit: "prevent-and-reset"` in Vue: the values saved are the new start of `isDirty` and `reset`. Phase 9 needs it, or it would warn people who have just saved
- [x] A field written from outside, as `form.setFieldValue("city", "Roma")` in Vue: `$.send(AddressForm.Form, AddressForm.write("city", "Roma"))`, from a component drawn in the form
- [x] The pages [*Saved*](stories/form/saved.mdx) and [*Write from outside*](stories/form/write-from-outside.mdx)

Known limits:

- The page's own `update` can't write: the component that writes is inside the `view` of `Form`. A service the form listens to would lift this, if someone brings a case
- `write` replacing a whole list keeps the row keys by position, so a late write to an old `row.path` can reach another person

## Phase 8. Release

- [ ] Example page with a complete form, including a file upload example (without the HTML `accept` attribute, validating file type/size with clear errors)
- [ ] Component catalog on [GitHub Pages](https://makhbeth.github.io/omegaform/) with Storybook, via `@makhbeth/storybook-effect-ui`: fork in `~/Projects/storybook-effect-ui` and on [GitHub](https://github.com/MakhBeth/storybook-effect-ui) (2026-12-18), with stories from `Case`; 0.2.0 is on npm. Automatic publishing from `main` is active in CI. Code-only panel (`controls: false`, `actions: false`). The toolbar switches theme: system (default), light or dark. Stories: the README, the form (`stories/form`: ready, with errors, saving, refused, clear, custom summary, custom theme), translations (`stories/translations`: custom copy, translated, live switch, external i18n), and the inputs (`stories/inputs`: text types, numbers with the `range` warning, choices, hints and tips, custom renderer, custom wrapper), rows and unions (`stories/rows`), and AutoGen (`stories/autogen`), the full file of each story shown in the Code panel, followed by the renderer it imports; plus the file upload example in phase 8
- [x] [UX principles in the README](README.md#ux-principles)
- [x] [Quick start](stories/quick-start/quick-start.mdx) on its own page in the Storybook docs (2026-12-26), from the install to the first form that saves. Only at the end it suggests the oxlint plugin and the `SKILL.md`. The README only links to it
- [ ] For multi-step forms, document the mandatory review step with editing before confirmation
- [x] JSDoc on the public API (`init`, `make`, `Form`, `Input`, `Errors`, `Status`, `AutoGen`, `Rejected`, `renderer`, and form parts) so every agent and IDE sees contracts and limits straight from the types (2026-12-26). Known limit: hovering the call `Form(` shows the text of Effect UI, whose call signature has its own; ours is on the completion and in the `.d.ts`
- [x] Oxlint plugin in the package (`@omega-effect/form/oxlint`, 2026-12-25): 16 rules, 10 errors and 6 warnings, turned on by one `extends` line. The rules and their messages are in the [design](docs/superpowers/specs/2026-12-25-oxlint-plugin-design.md), the examples in the [docs](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-linting-setup--docs). `pnpm lint` runs them on the stories. Known limits:
  - `require-status-with-save` doesn't see a `make` in another file
  - `branch-input-in-match` doesn't see a view that draws only `address`: the rule reads the code and not the types
  - `require-status-with-rows` doesn't know that an `AutoGen` draws a list, and doesn't see a row drawn by a function defined elsewhere, `people.rows.map(drawPerson)`
  - `errors-before-buttons` reads the order in the code: when `Errors` and a field are on two branches of a ternary, as in a form with steps, it can warn for nothing
  - `wrapper-complete` and `renderer-complete` check that each piece is used, not that it ends up on the right element
- [x] [Skill for agents](skills/omegaform/SKILL.md) in the package (2026-12-26): only what neither TypeScript nor oxlint can check, without examples (Davide). An agent finds it through a line in `AGENTS.md`, as the page [Agents.md](stories/agents/agents.mdx) says
- [x] Package name: `@omega-effect/form` (Davide, 2026-12-24). A future `omega-components` would be `@omega-effect/components`; the monorepo waits for it
- [x] The `omega-effect` organization on npm, created by Davide on 2026-12-24
- [x] Package build (2026-12-25)
- [x] Publishing: CI publishes from `main` when the version in `package.json` is not on npm yet, then makes the tag and the GitHub release
  - [x] First version, `0.1.0`, with a temporary token (2026-12-26)
  - [x] Trusted publishing on npm (`MakhBeth/omegaform`, `ci.yml`), confirmed by `0.1.1` (2026-12-26): no token, nothing to renew

## Phase 9. Unsaved changes

After v1. It starts from the clean form of phase 7.bis.

- [ ] Persistence (local, session, querystring): for example, people reload the page and the name they typed is still there. In Vue `banKeys` is inverted: `banKeys: ["password"]` saves only the password. Decide too which wins between `initial` and what was saved, today `defaultValuesPriority`
- [x] A warning before leaving with unsaved changes: when closing the tab (`preventWindowExit`), closing a dialog (`usePreventClose`, `useOnClose`) and following a link. [Design](docs/superpowers/specs/2026-12-26-leaving-design.md), by Patrick Roza in [#6](https://github.com/MakhBeth/omegaform/pull/6). The page [*Leaving*](stories/qol/leaving.mdx) starts the group *QOL*, beside [*Persistence*](stories/qol/persistence.mdx), which only outlines what is coming

Tests to translate: `WithDefaultConstructorPersistency`. `DialogBlockingI18n` is in `test/ui/leaving.test.ts`: the words of the question are the app's.

## After v1

- Asynchronous per-field checks: for example, "This username is taken" while people type. Today it comes from `save`, with `Rejected`.
- Rows of an array: add one already filled in, as `field.pushValue({ name: "Mario", age: 0 })` does in Vue, insert one in the middle, reorder.
- A check on a single `Input`, as `validators: { onChange }` in Vue. Here the rule goes in the Schema.
- HTML in the label of a single field, such as a link in "I accept the terms". Today it takes a `wrapper` or the `field` part.
- `meta` and the OpenTelemetry span on submit: in Vue `handleSubmit({ from: "toolbar" })` reaches `onSubmit`, here `save` gets only the value.
- `sort` and `filterMap` in `AutoGen`, if someone brings a case (phase 7).
- A shared key for the setup of OmegaForm, if someone brings a case that the cascade doesn't cover (phase 5.bis).
