# Minimal Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a Schema to an Effect UI form that people can fill in and submit, and that explains its errors: `OmegaForm.init`, `make`, `Form`, a text `Input`, `Errors` and `Status`.

**Architecture:** The rules on when to validate and which errors to show live in a pure session in the core, tested without a UI. `Form` is a headless component that keeps the session in its Model and shares it with `shares`. `Input` and `Errors` read it with `reads` and write with `$.send`.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/kit`), `vitest` 5.1.2. New, for the tests only: `@vitest/browser-playwright` 5.1.2, `playwright` 1.65.2.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), with the [UX rules](../../../README.md#ux-principles) and [phase 2 of the TODO](../../../TODO.md#fase-2-form-minimo).

**Tried before writing:** a throwaway prototype on `effect` 4.2.1, with `strict` and `exactOptionalPropertyTypes`, confirmed the generic types split over several files, Enter and focus in Chromium, and every behavior marked with ✓.

> **After execution, 2026-12-18:** Davide removed `isSecret` and the automatic `type="password"`: what reaches the frontend is not secret. The entries about secrets below no longer apply.

## Global Constraints

- Only runtime dependency: `effect` 4.2.1, exact version. The new dependencies are `devDependencies`, at exact versions.
- `src/core/` doesn't import from `effect/ui`. `src/ui/` imports the core from its single files, as the core itself does.
- `strict` and `exactOptionalPropertyTypes` on. No `any` in public signatures.
- At most one full decode per revision of the draft. Reading `isValid` or rendering never decodes.
- The decoded value never enters the Model: it only leaves towards `save` or with `Submitted`, and once handed out it isn't reused.
- Default texts in English, always replaceable through `trans`.
- Every task ends with `pnpm verify` and `pnpm lint:anti-slop` green and a commit, without attribution lines.

## Choices of this phase

- **`Input` and `field` accept text fields only.** The path compiles if the encoded value, leaving out `null` and `undefined`, is exactly `string`: it is the design's compatibility rule applied to the only renderer. Numbers, `Literals`, `Redacted` and containers are compile errors until phase 4, instead of an input that writes the wrong type.
- **`init` accepts only `trans`.** `inputs`, `frame` and `errors` come with the registry, in phase 4.
- **No classes and no CSS**, and no `autocapitalize`, `autocorrect`, `spellcheck` attributes: phase 4.
- **`aria-required` in place of `required`.** Some screen readers announce "invalid" on a `required` field that is still empty, before any submit.

## Review Focus

1. A secret encoded as a string, alone, inside a secret struct or in a union such as "empty or password": what is typed can't be read on screen. → Task 1, 3 and 4
2. A double submit while saving: only one `Submitted`. → Task 3
3. A server error on a field corrected since, followed by a submit the Schema stops: the old error doesn't come back. → Task 2
4. A server answer that arrives after a reset: it isn't shown on the new draft. → Task 2
5. The same field with a Schema error and a server error: one entry in the summary. → Task 5

## Files

| File | Responsibility |
|---|---|
| `src/core/validate.ts`, `label.ts`, `meta.ts` | error and label of the `_tag`, secrets recognized everywhere |
| `src/core/session.ts` | when to validate and what to show, memory of the decode |
| `src/core/shape.ts` | the types `Initial`, `Draft`, `Holds` |
| `src/ui/field.ts` | value, label, errors and ARIA attributes of a field, used by `Form` and `Input` |
| `src/ui/form.ts`, `input.ts`, `errors.ts`, `status.ts` | one component each |
| `src/init.ts`, `src/index.ts` | `init` and `make`; `export * as OmegaForm from "./init.ts"` |
| `vitest.config.ts` | the `node` and `browser` projects |

---

### Task 1: `_tag` and secrets in the core

**Files:** Modify `src/core/validate.ts`, `src/core/label.ts`, `src/core/meta.ts`, `src/core/index.ts`. Test: `test/core/validate.test.ts`, `test/core/label.test.ts`, `test/core/meta.test.ts`

**Interfaces — Produces:**

```ts
const isSecret: (root: Node, path: string, draft?: unknown) => boolean   // meta.ts
```

`makeValidator` keeps its signature. `fieldLabel` also accepts `undefined` in `label`, `trans` and `i18nNamespace`, because that is how the optional props of Effect UI arrive.

- [x] Failing tests on the validator. `Shape` is `Union([Struct({ _tag: Literal("Circle"), radius }), Struct({ _tag: Literal("Square"), side })])`. ✓

| Schema and draft | Expected error |
|---|---|
| `{ shape: Shape }`, `shape: {}` | `shape._tag`: `The field cannot be empty` |
| `{ shape: Shape }`, `shape: { _tag: "No" }` | `shape._tag`: `The entered value is not a valid select: Circle, Square` |
| `{ shape: NullOr(Shape) }`, `shape: {}` | `shape._tag`: `The field cannot be empty` |
| `Shape` at the root, `{}` | `_tag`: `The field cannot be empty` |
| `{ rows: Array(Shape) }`, `rows: [{}]` | `rows.0._tag`: `The field cannot be empty` |
| `{ shape: Union([Circle, Square, String]) }`, `shape: {}` | stays on `shape`: the union also has a member without fields |
| `{ u: Union([Struct({ _tag: Literal("A"), a }), Struct({ b: NonEmptyString })]) }`, `u: { b: "" }` | stays `u.b`: one branch doesn't want the tag |
| the same with `_tag: optionalKey(Literal("B"))` in the second branch | stays `u.b`: there the tag may be missing |

- [x] Failing tests on the label: `shape._tag` without translations or title → `Shape`; `rows.0._tag` → `Rows`; with `trans` the key stays `general.fields.shape._tag`; `_tag` at the root stays `_tag`.
- [x] Failing tests on `isSecret`. ✓ True for `RedactedFromValue(String)`, also in `NullOr` and in a row; for `card.pin` with `card: RedactedFromValue(Struct({ pin: String }))`; for `Union([Literal(""), RedactedFromValue(String)])`. False for a string next to a secret in the same row.
- [x] Run `pnpm test`: only the new cases fail.
- [x] Implement. The error moves in the `AnyOf` branch of `collect`, when the `AnyOf` has no inner errors, that is when for Effect no branch applies, and `lookup` finds a union with a `tag`, without a `leaf`, whose `_tag` in the draft isn't among the options. A `message` written in the Schema wins over the text. `isSecret` looks at the node at the path and at all those around it, and for each one at every member of the union (`membersOf`), not only at the one that describes the field.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(core): report a missing tag on the tag and find every secret`.

### Task 2: Session

**Files:** Create `src/core/session.ts`. Modify `src/core/index.ts`. Test: `test/core/session.test.ts`

**Interfaces — Consumes:** `init`, `change`, `submit`, `reset`, `rejections`, `FormState` from `state.ts`; `FieldError` from `validate.ts`. **Produces:**

```ts
interface Session {
  readonly state: FormState
  readonly shown: ReadonlyArray<FieldError>   // visible errors from the Schema
  readonly isValid: boolean | undefined       // undefined: this draft hasn't been validated
}
const Session: Schema.declare<Session>        // for the Model of Form
type Validate<T> = (draft: unknown) => Result.Result<T, ReadonlyArray<FieldError>>   // the one of makeValidator
interface Decoder<T> {
  readonly check: Validate<T>                 // at most one decode per draft, known by reference
  readonly take: Validate<T>                  // like check, but forgets the value it hands out
}
const makeDecoder: <T>(validate: Validate<T>) => Decoder<T>

const startSession: (root: Node, initial?: unknown) => Session
const changeField: (root: Node, decoder: Decoder<unknown>, session: Session, path: string, value: unknown) => Session
const leaveField: (decoder: Decoder<unknown>, session: Session, path: string) => Session
const trySubmit: <T>(decoder: Decoder<T>, session: Session) =>
  { readonly session: Session; readonly value: Option.Option<T> }
const resetSession: (session: Session) => Session
const visibleErrors: (session: Session, rejected: ReadonlyArray<FieldError>) => ReadonlyArray<FieldError>
```

| Transition | Validation | `shown` | `isValid` |
|---|---|---|---|
| `changeField`, same value | no | same session, by reference | unchanged |
| `changeField`, `shown` empty | no | empty | `undefined` |
| `changeField`, `shown` not empty | yes | new errors, only on the paths already in `shown` | result |
| `leaveField`, field not edited | no | same session, by reference | unchanged |
| `leaveField`, field edited | yes | new errors on the paths already in `shown` and on this one | result |
| `trySubmit`, failed | yes | all | `false` |
| `trySubmit`, successful | yes, with `take` | empty | `true` |
| `resetSession` | no | empty | `undefined` |

A field is edited if `state.edited` contains its path or a path around it (`""` included).

A failed `trySubmit` sets `submitted: true` but keeps `edited`: the core's `submit`, which empties it, is only for when the value really leaves. The reset of the form empties `rejected`.

`makeDecoder` keeps a `WeakMap` keyed by the draft, skipped when the draft isn't an object. Drafts are immutable, so the reference is the revision. The value handed out is forgotten for two reasons: two forms with the same `initial` start from the same draft and must not get the same object, and whoever gets it may change a `Date` or wipe a `Redacted` with `wipeUnsafe`.

- [x] Failing tests. `runs()` counts the calls to the `Validate` given to `makeDecoder`. `Pair` is `Struct({ a, b })` with `isMinLength(2)` on both.

```ts
it("stays quiet until the first submit", () => {
  // two changeField on "a"
  assert.strictEqual(runs(), 0)
  assert.isUndefined(session.isValid)
})

it("shows every error on a failed submit, and only refreshes those afterwards", () => {
  // { a: "", b: "" } -> trySubmit
  assert.isTrue(Option.isNone(failed.value))
  assert.deepStrictEqual(paths(failed.session), ["a", "b"])
  assert.isTrue(failed.session.state.submitted)
  // a = "ok"                                   -> paths ["b"], isValid false
  // a = "x", wrong again                       -> paths ["b"]: it shows at the next submit
  // b = "ok", with a still wrong               -> paths [],    isValid false
  // a = "xy"                                   -> no further decode
})

it("clears an error whose cause is another field", () => {
  // filter on the struct with path ["confirmation"], then the same filter without a path: general error
  // change `password` until it matches         -> paths [], isValid true
})

it("checks on leaving only an edited field, and shows only its error", () => {
  assert.strictEqual(leaveField(decoder, fresh, "a"), fresh)
  // a = "x", leaveField "a"                    -> paths ["a"], b stays hidden, submitted false
})

it("does not bring back a server error on a corrected field when the schema stops the submit", () => {
  // sent; rejected = [{ path: "a", message: "taken" }]; a = "other"; b = "x"; trySubmit fails
  assert.deepStrictEqual(visibleErrors(session, rejected).map((error) => error.path), ["b"])
})

it("decodes a draft once until its value is handed out", () => {
  // failed submit, then again without changes           -> runs() stays 1
  // last correction (valid draft), then submit          -> no further decode
})

it("hands out a value only once", () => {
  // two sessions with the same complete `initial`, { born: "1815-12-10", pin: "1234" }
  // with born: DateFromString and pin: RedactedFromValue(String)
  assert.notStrictEqual(first.born, second.born)
  // Redacted.wipeUnsafe(first.pin), then submit the first session again, without changes
  assert.strictEqual(Redacted.value(again.pin), "1234")
})
```

- [x] Run `pnpm test test/core/session.test.ts`: it fails because the file doesn't exist.
- [x] Implement and export from `src/core/index.ts`.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(core): decide when a form validates and what it shows`.

### Task 3: `init`, `make` and `Form`

**Files:** Create `src/core/shape.ts`, `src/ui/field.ts`, `src/ui/form.ts`, `src/init.ts`, `src/index.ts`, `vitest.config.ts`. Modify `package.json`, `src/core/index.ts`. Test: `test/core/shape.types.ts`, `test/ui/form.test.ts`, `test/ui/form.types.ts`, `test/ui/form.browser.test.ts`

**Interfaces — Consumes:** Tasks 1 and 2, `describe`, `lookup`, `get`, `fieldLabel`, `isDirty`. **Produces:**

```ts
// src/core/shape.ts ✓
type Initial<E> = E extends Redacted.Redacted<unknown> ? E
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Initial<E[K]> }
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Initial<E[K]> }
type Draft<E> = E extends number ? E | PendingNumber
  : E extends Redacted.Redacted<infer A> ? A
  : E extends ReadonlyArray<unknown> ? { readonly [K in keyof E]: Draft<E[K]> | undefined }   // an emptied row
  : [Path<E, 1>] extends [never] ? E
  : { readonly [K in keyof E]?: Draft<E[K]> }
type Same<A, V> = 0 extends 1 & A ? false : [A] extends [never] ? false
  : [A] extends [V] ? [V] extends [A] ? true : false : false
/** The paths of `P` whose field holds exactly `V`, checked one by one. `any` doesn't count. */
type Holds<E, P extends string, V> = P extends unknown ? Same<NonNullable<At<E, P>>, V> extends true ? P : never : never

// src/ui/field.ts
interface FieldView {
  readonly value: string                     // "" if the draft doesn't have a string
  readonly label: string
  readonly required: boolean
  readonly errors: ReadonlyArray<string>
  readonly type: "text" | "password"         // password when `isSecret`
}
type ReadField = (form: Shared, path: string, options?: { readonly label?: string | undefined; readonly required?: boolean | undefined }) => FieldView
const controlAttrs: (field: FieldView, ids: { readonly id: string; readonly errorId: string }, path: string) =>
  // id, name = path, type, aria-required, aria-invalid "true" and aria-describedby = errorId only with errors
const guides: (path: string, validateOnBlur: boolean | undefined) => boolean   // also true for a path that ends in _tag

// src/ui/form.ts
interface Shared {                           // the value of `shares`
  readonly state: FormState
  readonly errors: ReadonlyArray<FieldError> // visibleErrors
  readonly saving: boolean
  readonly fields: ReadonlyArray<{ readonly path: string; readonly label: string | undefined; readonly id: string }>
}
const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path, value: Schema.Unknown }, LeftField: { path }, SubmittedForm: {}, ClickedReset: {},
  Saved: { result: Schema.Unknown }, Refused: { errors }
})                                           // gets ChangedField and LeftField from its readers
class Rejected extends Schema.TaggedError<Rejected>()("OmegaForm.Rejected", {      // exported from src/init.ts
  errors: Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }))
}) {}
type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">
const makeForm: <const Name extends string, T, E, A = T, R = never>(name: Name, schema: Schema.Codec<T, E>,
  options: { readonly trans?: Trans | undefined; readonly i18nNamespace?: string | undefined; readonly save?: SaveWith<T, A, R> | undefined }) =>
  { readonly Form: /* headless */; readonly readField: ReadField }
type Made<Name extends string, T, E, A, R> = ReturnType<typeof makeForm<Name, T, E, A, R>>

// src/init.ts
const init: (config?: { readonly trans?: Trans }) => {
  readonly make: (name, schema: Schema.Codec<T, E>, options?: { readonly i18nNamespace?: string; readonly save?: SaveWith<T, A, R> }) => { readonly Form }
}
```

Props of `Form`: `initial?: Initial<E>`, nothing else. Event: `Submitted: { value: A }`, emitted when everything is done: without `save` at once, with the decoded value; with `save` after it succeeds, with its result. A single event, because `onEmit` demands a handler for each one. The Model is `{ session, saving, outdated, rejected }`. `restore: false`. ✓

Parts: `root` (`<form>`), `submit` (`<button type="submit">`, with `data-loading` while saving and never `disabled`), `reset` (`<button type="button">`), `field(path, { validateOnBlur? })`, `values: Draft<E>`, `isDirty`, `isValid`, `submitted`, `saving: boolean`. `field` returns a `FieldView` plus `id`, `errorId` and the `input` part; its path is `P & Holds<E, P, string>` with `const P extends Path<E>`.

Details the signature and the tests don't tell:

- `Schema.declare((_): _ is Initial<E> => true)` gives `initial` its type without a second schema.
- When `trySubmit` leaves `isValid` false, `update` runs `FormFocusInvalid.make({ ref: Root })` from `effect/ui/kit`, with an `Html.ref` put there by `root`. It waits for the render that writes `aria-invalid`.
- `save` runs through `Command.match`, which sends `Saved` or `Refused`. While `saving` is true the inputs of `field` and of `Input` are `disabled` and `SubmittedForm` does nothing. The same holds after a reset: `outdated` remembers that a refusal is to be ignored. `save` starts only after the button has taken the focus (`ShownSaving`), so even an immediate refusal finds the focus in the right place.
- A valid submit empties `rejected`. `Refused` fills it, except after a reset. ✓
- The browser drops the focus of a field that gets disabled. When `save` starts, after the render, if the focus was in a field of the form or was lost, it moves to the `submit` button. On `Refused`, if the focus is still on the button or was lost, it goes to the first invalid field with `FormFocusInvalid`. If the person has moved, even just to Reset, the focus is left alone. ✓
- The `blur` handler is added only when `guides` is true, so the other fields send no messages.

`vitest.config.ts` ✓:

```ts
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: ["test/**/*.test.ts"], exclude: ["test/**/*.browser.test.ts"] } },
      {
        test: {
          name: "browser",
          include: ["test/**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [{ browser: "chromium" }]
          }
        }
      }
    ]
  }
})
```

- [x] Add `@vitest/browser-playwright` 5.1.2 and `playwright` 1.65.2, create `vitest.config.ts` and run `pnpm exec playwright install chromium`. `pnpm test` stays green.
- [x] Failing type tests. In `shape.types.ts`: `{ address: {}, rows: [{ text: "x" }, {}] }` is an `Initial`; `{ age: "3" }` and `{ rows: [{ nope: 1 }] }` aren't; `Draft` accepts a `PendingNumber` where there is a number; a recursive Schema compiles; `Holds<User, P, string>` is `P` for `string`, `string | null`, an optional one and `address.city`, and is `never` for a number, `"a" | "b"`, `Redacted`, a struct, `unknown` and `any`; for `"name" | "country"`, with `country: "IT" | "DE"`, it is only `"name"`; `Draft<{ rows: ReadonlyArray<string> }>["rows"]` has rows of `string | undefined`. In `form.types.ts`: `props` can be left out; `initial: { name: 3 }`, `form.field("age")` and `form.field(mixed)` with `mixed: "name" | "country"` don't compile; the `value` of `Submitted` is the decoded type (`birthday: Date`), and with `save` it is the type of its success. A `save` that fails with an error other than `Rejected` doesn't compile, nor does mounting the form without the layer of its command. ✓
- [x] Failing tests in `form.test.ts`, with `HtmlPlay` and the fields drawn by `form.field`. An `<output>` shows `` `${form.isValid} ${form.isDirty} ${form.submitted}` ``.

| Test | From | Assertions |
|---|---|---|
| `shows what is typed` | `InputReactivity` | `type(name, "hello")` → the `<span>` with `form.field("name").value` is `hello` and the input has the value `hello` |
| `emits the decoded value once` | `SubmitEffect` | `FiniteFromString` with `"42"` → `emitted` is exactly `[Saved({ n: 42 })]` |
| `keeps the draft and names the error when it does not decode` | | no event; text unchanged; `aria-invalid="true"`; `aria-describedby` equal to `errorId`; output `false true true`; focus and blur on the field leave the message there |
| `decodes once per draft, whoever reads it` | | a filter that always gives `true` counts the values other than `""` (`describe` already tries the empty one); `form.isValid` and `form.values` are read by the `view`. Typing before the submit: 0; a submit stopped by another field: 1; correcting that field: 2; a submit right after: still 2 |
| `revalidates after a failed submit` | `SubmitErrorClear` | submit with `a` and `b` empty; `a = "ok"` → `a` without `aria-invalid` (`toHaveAttribute("aria-invalid", false)`), output `false true true`; `b = "ok"` → `true true true` |
| `checks on blur only a field that drives the UI` | | with `validateOnBlur`: focus and blur without changes → `undefined false false`; `"x"` and blur → an error on `a`, none on `b`, output `false true false`. Without the option: no error |
| `does not send twice while it is saving` ✓ | `SubmitEffect` | `save` waiting on a `Deferred`: two `submit` → one call and no event; inputs disabled; button with `data-loading` and without `disabled`; on success → a single `Submitted` with the result, inputs enabled, no `data-loading` |
| `never shows a secret` | | `form.field` on `RedactedFromValue(String)`, `card.pin` and "empty or password" → `type="password"` |
| `resets to the initial values` | | after changes and errors: initial values, no `aria-invalid`, output `undefined false false` |
| `starts over with a new key, not with a new initial` | | changing only `initial` leaves the draft alone; changing `key` too starts over from the new one |
| `shows a server error until its field changes` | | refusal on `a`: it stays if `b` changes, it goes away if `a` changes |
| `clears server errors while it saves` ✓ | | refusal on `a`. A submit the Schema stops: the error stays. A valid submit: no error while saving. The very same refusal: the error comes back. A refusal after a reset: no error |

- [x] Failing test in `form.browser.test.ts`, with `BrowserHost.mountEffect` in a `Scope` closed at the end: Enter in the first field submits; with `b` and `c` wrong the focus goes to `b` and `toHaveAccessibleDescription` finds its message; once both are corrected, Enter emits `Submitted`. ✓
- [x] Failing test in `form.browser.test.ts` on saving: Enter in `a` with a valid draft → `a` disabled, focus on the button, which stays enabled; Enter and Space on the button don't submit again; refusal on `b` → focus on `b`; general refusal → focus still on the button; with the focus moved outside the form while saving, the refusal leaves it alone. ✓
- [x] Run `pnpm check` and `pnpm test`: they fail for the missing modules.
- [x] Implement.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, tick the items covered in `TODO.md`, commit `feat(ui): add init, make and the headless form`.

### Task 4: `Input`

**Files:** Create `src/ui/input.ts`. Modify `src/init.ts`. Test: `test/ui/input.test.ts`, `test/ui/input.types.ts`

**Interfaces — Consumes:** `Made`, `FormMessage`, `controlAttrs`, `guides`, `Holds`. **Produces:**

```ts
interface InputOptions { readonly label?: string; readonly required?: boolean; readonly validateOnBlur?: boolean }
const makeInput: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>) =>
  <M, const P extends Path<E>>(h: Html.H<M>, path: P & Holds<E, P, string>, options?: InputOptions) => /* child with key = path */
```

The component is called `` `${name}Input` `` and reports `{ path, label, id }` to the form, with `label` only if explicit. It draws a container with a `<label for>`, the control and, with an error, the first message in an element whose `id` equals `aria-describedby`. A required field adds ` *` to the label in a `<span aria-hidden="true">`, as today.

- [x] Failing type tests: `"name"`, `"address.city"`, `` `rows.${number}.text` `` and a nullable `"nick"` compile. A number, some `Literals`, `any`, a struct, a variable `"name" | "country"`, `"nope"`, `"rows.first.text"` and a tuple read at the wrong row, whose `At` is `never`, don't compile. An `Input` without its `Form`, or in the `Form` of another Schema, doesn't mount, as in `test/foundation/generatedForm.types.ts`. ✓
- [x] Failing tests in `input.test.ts`:

| Test | Assertions |
|---|---|
| `is named by its visible label` | a `textbox` named `Name` for a required field, so without the asterisk; with `label: "Born"` the name is `Born`; `aria-required="true"` only if required or with `required: true` |
| `links its first error` | two errors on the same field: the first one shows, inside the element `aria-describedby` points to |
| `empties a nullable field to null` | `NullOr(String)` typed and then emptied → `Submitted` with `null` |
| `reads a row that already exists` | from `IndexedInputErrors`: `rows.0.text` with `initial` shows `existing` |
| `hides what is typed into a secret` | the same three secrets as Task 3 → `type="password"`; the emitted value is a `Redacted` |
| `checks on blur only when asked` | as in Task 3, with `validateOnBlur: true` |
| `keeps two forms on one page apart` | typing in one leaves the other empty |

- [x] Run the tests: they fail for the missing `Input`.
- [x] Implement and add `Input` to what `make` returns.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, tick in `TODO.md`, commit `feat(ui): add the text input`.

### Task 5: `Errors` and `Status`

**Files:** Create `src/ui/errors.ts`, `src/ui/status.ts`. Modify `src/init.ts`, `TODO.md`. Test: `test/ui/errors.test.ts`, `test/ui/form.browser.test.ts`

**Interfaces — Consumes:** `Made`, with `Shared.errors` and `Shared.fields`. **Produces:**

```ts
const makeErrors: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>, trans?: Trans) =>
  <M>(h: Html.H<M>) => /* child */
const makeStatus: <const Name extends string, T, E, A, R>(name: Name, made: Made<Name, T, E, A, R>, trans?: Trans) =>
  <M>(h: Html.H<M>) => /* child */
const FocusControl: Command with args { ref: Renderer.Ref, id: string }   // modeled on FormFocusInvalid
```

It always draws a `<div role="alert" aria-live="polite">`, empty when there are no errors, so screen readers announce what appears in it. With errors, in order: the title `trans("form.includes_error")`, `The form includes errors` by default; the general errors; one entry per path, with its label and first message. The label is a `<button type="button">` if a mounted `Input` reports that path, otherwise text. That includes the fields drawn with `form.field`, which don't register: see the known limits.

`Status` always draws a `<p role="status">`: empty, or with `trans("form.saving")`, `Saving…` by default, while saving. It is needed because screen readers don't reliably announce the button's change of state. ✓

`FocusControl` looks for the `id` from the `getRootNode()` of the referenced element, so it works in a shadow root too, and does nothing where there is no DOM, as in `TestHost`.

- [x] Failing tests in `errors.test.ts`:

| Test | From | Assertions |
|---|---|---|
| `lists a field nobody draws` | `UnregisteredFieldError` | only `a` drawn and valid, `b` wrong → the summary contains `B` and its message, without a button |
| `shows a general error and clears it after correction` | `GeneralErrors` | filter on the struct with the text `Passwörter stimmen nicht überein` → in the summary; once `confirmation` is corrected, the summary is empty even before a new submit |
| `names one entry per indexed field`, with index 0 and 13 | `IndexedInputErrors` | one entry `Row text` with a button; with the `Input` taken out, one entry `Text` without a button |
| `leaves the field its own name` | | with the summary open, a `textbox` named `Row text` can still be found ✓ |
| `merges the schema's and the server's error on one field` | | a single entry, with the Schema's message |
| `says that it is saving` | | `status` there and empty, `Saving…` while saving, empty afterwards; with `trans` on `form.saving` the text changes |
| `translates its title and labels` | | `trans` on `form.includes_error` and `user.fields.b` with `i18nNamespace: "user"` |

- [x] Failing test in `form.browser.test.ts`: after a failed submit, pressing the button of the second invalid field in the summary takes the focus there. ✓
- [x] Run the tests: they fail for the missing `Errors` and `Status`.
- [x] Implement and add `Errors` and `Status` to what `make` returns.
- [x] Update `TODO.md`: phase 2 done, with the Vue tests translated; phase 3 as the next step; among the commands, `pnpm exec playwright install chromium` the first time; `errors` of `init` among the items of phase 4; the minor items solved in Task 1 (path and label of the `_tag`) taken out; the limits below added.
- [x] `pnpm verify`, `pnpm lint:anti-slop`, commit `feat(ui): add the error summary and the saving status`.

## Known limits, to carry over to the TODO

- Effect runs a filter on the whole struct only when every field is valid. If two different passwords are already reported and the first is made too short, the message about the difference goes away and comes back at the next submit.
- Effect UI stops a command when the component that issued it goes away: if the page is closed or `key` changes while saving, `save` is interrupted. In Vue it went on. Whoever needs that doesn't pass `save` and saves from a component that stays, with `Submitted`. ✓
- `save` lives at module level and doesn't see the props of whoever uses the form. An `id` goes in the Schema and in `initial`, without drawing it.
- Whoever draws the button without the `submit` part loses the focus after Enter.
- `form.field` is computed while rendering and can't register the field. In the summary that field appears as text, without a button; the focus after a failed submit still reaches the first invalid field.
- A general error from the server doesn't move the focus: the summary announces it.
- With a secret in the Schema, the plain draft still ends up in the state the server sends: `restore: false` isn't enough. It stays in phase 7, before any release.
- Every change renders all the `Input`s again: that is what phase 3 measures.
