# OmegaForm on Effect UI: design

Design from 2026-12-16, updated on 2026-12-21 with the [OmegaForm UX principles](../../../README.md#ux-principles). The [roadmap](../../../TODO.md) distinguishes the core already available from the renderers still to be implemented.

## Intent

OmegaForm starts from an Effect Schema and produces a form: it detects each field's type, picks the input, derives labels and errors, and delivers the decoded value. Today it lives in [`effect-app/libs/packages/vue-components`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/) and depends on Vue, Vuetify, TanStack Form, and effect-app.

We are rewriting it as a standalone project whose only runtime dependency is `effect`, using Effect UI (`effect/ui`) for rendering.

**Goals**

- From Schema to a working form without writing messages, `update`, or validation.
- Two usage levels: your own markup (headless) or ready-made inputs, with an HTML and CSS default.
- Each renderer declares the value type it reads and writes. The registry lets you both override a built-in renderer and add a new one.
- The compiler checks paths, field/renderer compatibility, and the output value.

**Out of scope for v1**

- Persistence (local, session, querystring, [`persistency.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/persistency.ts)) and navigation blocking with unsaved changes ([`blockDialog.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/blockDialog.ts)).
- Asynchronous per-field checks.
- Adapters for Vue, React, terminal, or native.

**What would make this a failure**

- Having to rewrite every input just to change appearance.
- A second validation model alongside Schema.
- A clone of TanStack's API.

## Constraints

- Sole runtime dependency: `effect`, pinned to an exact version. Verification was done on **4.2.1**.
- `effect/ui` is marked `@stability experimental`: upgrading `effect` is a deliberate step, with green tests.
- `strict` and `exactOptionalPropertyTypes` enabled from day one: Effect UI requires them. The initial spike ran without the second flag.
- Code reused from effect-app requires checking its license first.

## Approaches considered

| | What | Pros | Cons |
|---|---|---|---|
| A | Headless component generated from the Schema | free markup, little code | state lives in the form, parent receives events |
| B | Pure functions only, like Effect's `Validation` | total control | messages and `update` rewritten in every form |
| C | Complete pre-styled form | fastest to adopt | ships with a look to customize |

**Choice: A as the foundation, with C on top via `init` and the input registry.** The pure functions of B remain the internal core.

`Validation` from `effect/ui` is not enough as a core: it has flat fields and hand-written rules, with no nested paths, arrays, or metadata derived from Schema.

## API

```ts
// once per application
export const form = OmegaForm.init({
  trans,   // optional: translator function or typed Messages dictionary
  wrapper, // optional: label, hint, error and tip around the control
  errors,  // optional: how to render the summary
  inputs: {
    rating: OmegaForm.renderer<number>((h, f) =>
      f.wrap(Stars(h, {
        props: { value: f.value ?? 0, attrs: f.attrs, labelId: f.labelId },
        onEmit: { Rated: ({ value }) => f.change(value) }
      })))
  }
})

// once per form, at module level
const User = Schema.Struct({ name: Schema.String, score: Schema.Number })
const UserForm = form.make("UserForm", User, {
  i18nNamespace: "user",
  save: (user) => SaveUser.make({ user })   // a Command.Service that can fail with OmegaForm.Rejected
})

// inside an Effect UI component view
UserForm.Form(h, {
  props: { initial: { name: "Ada" } },
  onEmit: { Submitted: ({ value }) => Msg.SavedUser({ value }) },
  view: ({ root, submit }) => root(h.form).children(
    UserForm.Input(h, "name"),
    UserForm.Input(h, "score", { label: "Rating", kind: "rating" }),
    UserForm.Errors(h),
    submit(h.button).children("Save"),
    UserForm.Status(h))
})
```

`form.make` returns:

| Member | What it does |
|---|---|
| `Form` | headless component: state, validation, submit |
| `Input(h, path, { label?, hint?, tip?, kind?, options?, required?, validateOnBlur?, attrs?, min?, max?, step? })` | one field, picked from the registry; `min`, `max` and `step` are for number fields |
| `write(path, value)` | the message that writes a field from a component drawn in `Form`'s `view`: `$.send(UserForm.Form, UserForm.write("name", "Ada"))`. Details in the [design](2026-12-26-values-from-outside-design.md) |
| `Errors(h)` | error summary |
| `Status(h)` | `role="status"` with "Saving…" while saving |
| `AutoGen(h, { pick?, omit?, order?, labelMap?, draw? })` | all fields from the Schema, with lists, unions and nested structs. `draw` draws one by hand: `draw: { notes: (path) => UserForm.Input(h, path, { kind: "textarea" }) }`. Details in the [design](2026-12-24-autogen-design.md) |

Parts passed to `Form`'s `view`:

| Part | What it does |
|---|---|
| `root` | applies `novalidate`, submit handling and, unless you set another one, `method="post"` to your `<form>` |
| `field(path, { validateOnBlur? })` | value, errors, label, `required`, control and error `id`s, and an `input` part, for rendering a field from scratch |
| `array(path)` | `rows`, plus the parts `error` and `add`. Each row has `key`, `index`, `path`, and the parts `root`, `title` and `remove`. `row.path` holds the key of the row, `people.#3`, and goes in `Input` and `array`: to read a value, use `row.index`. Details in the [design](2026-12-24-arrays-unions-design.md) |
| `tag(path)` | `{ _tag: "Cat" }`, or `null` while nobody has chosen: read it with `Match` to choose which branch to render. `tag()` for a union at the root |
| `reset` | part for the button that restores the initial values, or the last ones saved |
| `clear` | part for the button that restarts the form from the Schema's defaults, ignoring `initial`: baseline, draft, errors and submit attempts, so a later `reset` stays on the defaults |
| `values` | current read-only draft (`Draft`) |
| `isDirty`, `isValid`, `submitted` | edits relative to startup or to the last save, result of full validation for this draft, and whether a submit has been attempted. `isValid` is `undefined` until the current draft has been validated, and reading it never triggers validation |
| `submit` | part for the submit button: loading (`data-loading`) and `aria-disabled="true"` while saving, never `disabled` |
| `saving` | true while saving |

Props of `Form`: `initial` (partial encoded values, nested included, read only at startup) and `trans` (optional reactive translator function or typed `Messages` dictionary, merged over `init`'s `trans` so switching language or overriding copy per form updates labels, `(optional)`, summary, status, and visible errors without losing the draft). Changing `key` restarts the form with the new `initial`.

The form has no `disabled` prop. People who cannot edit the data see it as text, not as a disabled form.

Paths use dots only, including in arrays: `users.0.name`. Current OmegaForm uses `users[0].name`.

## From draft to submit

| Representation | Where it is used | Example |
|---|---|---|
| `Draft` | Mutable form state. Can hold missing fields and unfinished numbers, dates and times. | `{ name: "Ada", score: { _tag: "PendingNumber", text: "-" } }` |
| `Encoded` | Input type expected by the Schema. Determines paths and field types. | `{ name: "Ada", score: 3 }` |
| `Type` | Result of successful decoding, delivered via `Submitted`. | With `Schema.DateFromString` a date enters as a string and leaves as a `Date`. |

At startup, defaults are applied to keys absent from `initial`. The form keeps this draft as the baseline for `isDirty` and `reset`, until a `save` succeeds: then it is the draft that was submitted. Struct keys may be missing at any depth, including in array rows. An absent field remains distinct from a key present with the value `undefined`.

For fields whose encoded type is `number`, the draft may hold a `PendingNumber` while someone is typing `-` or `1,` in a comma-decimal locale. Once the number is complete, the control replaces it with the numeric value. For a Schema that accepts strings as input and produces numbers, the field keeps the string instead. Emptying the control follows the [emptied-field rules](#behaviors-to-keep). Reset also drops any in-progress text.

A date or a time that isn't one yet is held as a `PendingDate`, with the text of its three parts, or a `PendingTime`, with the text typed. Both are objects, which every text schema refuses, so the usual decode stops them and the error says what to fix. Only a schema that recovers from a failed decode, with `catchDecoding`, replaces them with its own value. `values` leaves them out, as if the field were empty. Once the text is a date or a time, the draft holds `2026-03-27` or `14:30`.

Effect turns 31 February into 2 March, so the core reads the text of a `Schema.DateFromString` first, wherever it comes from: it needs a real year, month and day. A date with a text format of its own is left to its schema, and so is one inside a struct or a list with a decoding default or `encodeKeys`.

To validate, the core prepares an `unknown` candidate from the draft and passes it to the Schema's decoder. For an unfinished number it passes the text in place of the `PendingNumber` object. That way the numeric Schema reports the error on the right path and the form avoids submitting the last valid number. No casting of the draft to `Encoded`. The result of that single decode feeds `isValid`, the errors, and, when requested, `Submitted`. A failed attempt leaves the draft untouched.

## Input selection

Today: detection in [`OmegaInternalInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInternalInput.vue) and [`meta/checks.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/checks.ts), defaults in [`OmegaInputVuetify.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInputVuetify.vue), registry in [`createUseFormWithCustomInput.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/createUseFormWithCustomInput.ts) (example: [`InputRegistry.vue`](../../../../effect-app/libs/packages/vue-components/stories/OmegaForm/InputRegistry.vue)), type list in [`types.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/types.ts).

1. **Kind:** explicit `kind`, otherwise detected from the Schema.
2. **Registry:** if `inputs` contains that kind, it wins, even over a built-in kind.
3. **Default:** a record of the built-in renderers, typed by `Builtins`. Adding a kind without its renderer fails to compile.

A kind with no renderer at runtime falls back to a text input with a console warning, as today.

| Kind | Source | Default |
|---|---|---|
| `string`, `email` | detected | `<input>` |
| `date` | detected (`Schema.DateFromString`), or `kind` on a string | 3 separate inputs (Day, Month, Year), which write `2026-03-27` |
| `number` | detected | control that preserves typed text |
| `boolean` | detected | native checkbox |
| `radio` | detected (`Literals`, `_tag`) | native radio buttons, with × when the field is optional |
| `checkboxes` | detected (array of values) | group of native checkboxes |
| `select` | `kind`, the last resort | `<select>` |
| `multiple` | `kind`, the last resort | kit `Select` with `multiple` |
| `password` | explicit `kind` only | `<input type="password">` |
| `unknown` | detected | text `<input>` |
| `textarea` | `kind` | `<textarea>` |
| `time` | `kind` on a string | one text input that accepts many formats and writes `14:30` (avoid native `type="time"`). On leaving the field, the time understood shows next to it when the text says it another way |
| `tel`, `url`, `color`, `search` | `kind` | native element |
| `range` | `kind` (opt-in, discouraged in docs/stories) | native `<input type="range">` |
| `autocomplete`, `autocompletemultiple` | `kind` | kit `Combobox` |

Rules:

- **Options:** explicit if passed, as `{ value, label }`, otherwise derived from `Schema.Literals`. Today they always have to be passed manually. A field of any text or number needs them to be drawn as a choice. A value the draft holds that is not among them is drawn too.
- **A select is never the default.** One value from a list is drawn as `radio`, several as `checkboxes`, however many the options are. For a long list of options people already know, such as countries or cities, pass `kind: "autocomplete"` or `"autocompletemultiple"`: they type instead of looking through it. The Schema can't tell the two apart, so whoever writes the form chooses. Decided by Davide on 2026-12-22, following Adam Silver, for whom a select is the last resort. It replaces the choice of `multiple` made earlier that day.
- The numeric control accepts both `.` and `,` and preserves typed text on blur too. Converting for the Schema must not rewrite visible text. Limits are checked during validation.
- The renderer applies [the typing and autofill preferences](../../../README.md#respect-what-people-type). The HTML `autocomplete` token describes the field's purpose and is independent of the `Combobox` renderer.

### Renderer contract

`OmegaForm.renderer<V>(render)` builds a `Renderer<V>`, an object with `render`, and declares the value the control knows how to read and write. For example, `rating` works with `number`. The excerpt shows how `V` determines the operations available on the field.

```ts
interface Renderer<V> {
  readonly render: (h: Html.H<InputMessage>, field: Field<V>) => View
}

interface Field<V> {
  readonly value: V | null | undefined
  readonly pendingText: string | undefined
  readonly pendingNumber: [V] extends [number] ? (text: string) => InputMessage : never
  readonly pendingTime: [V] extends [string] ? (text: string) => InputMessage : never
  readonly pendingParts: DateParts | undefined // day, month and year as typed
  readonly pendingDate: [V] extends [string] ? (parts: DateParts) => InputMessage : never
  readonly dateLabels: DateParts // the names of the three inputs
  readonly change: (value: V) => InputMessage
  readonly numeric: Numeric | undefined // on a number field only
  readonly options: ReadonlyArray<FieldOption> // value, key, label and remove
  readonly texts: ChoiceTexts // clear, noMatch, close and removed
  readonly clear: () => InputMessage
  readonly blur: () => InputMessage
  readonly wrap: (control: View) => View
  readonly control: <R>(builder: { readonly attrs: (attributes: Attrs) => R }) => R
  readonly attrs: Attrs
  // Also id, labelId, hintId, tipId, errorId, path, label, kind, required, hint, tip, errors, and meta
}
```

The numeric control sends incomplete text via `pendingNumber(text)`. The form hands it back in `pendingText` with `value: undefined`. A time does the same with `pendingTime(text)`, and a date with `pendingDate(parts)` and `pendingParts`. `change(value)` and `clear()` clear in-progress text. On a number field, `numeric` holds `min`, `max`, `step`, `largeStep`, `integer`, `decimalSeparator`, `increase` and `decrease`. The limits come from `Input`'s options, else from the Schema. An exclusive limit becomes the next integer inside. For decimals it stays as it is, and the Schema refuses it on submit. The −/+ buttons carry `data-omega-form="step"`: `[data-omega-form="step"] { display: none }` hides them, and the arrow keys still work. A `readonly` slider is drawn `disabled`, since HTML ignores `readonly` there. `control(builder)` applies what OmegaForm sets (id, name, ARIA links, `disabled`) and the `attrs` of `Input` to the element that takes the focus. A control drawn inside a component, like `Stars` above, gets the same attributes as the `attrs` prop and names a group with `aria-labelledby={labelId}`. If a renderer needs local state, for instance for a popup, it renders a component and maps its events onto the field messages.

For a path `P`, `Input` extracts `NonNullable<At<Encoded, P>>`. To pick an explicit renderer, the field's value must be assignable to `V` on read and `V` must be assignable to the field on write. Whole types are compared, unions included. A renderer that can write any number is unsafe for a field restricted to `1 | 2 | 3`. Option controls are typed with `Choice`, an opaque value: they can only write one they got from `options`, so they fit every list. An override in `init` must preserve the built-in renderer's contract even when `AutoGen` picks it.

```ts
UserForm.Input(h, "score", { kind: "rating" })
// @ts-expect-error rating writes numbers and name is a string
UserForm.Input(h, "name", { kind: "rating" })
// @ts-expect-error the registry does not contain stars
UserForm.Input(h, "score", { kind: "stars" })
```

### Wrapper and CSS

`wrap` draws the label and `hint` (what people must know first) above the control, the error and `tip` (advice they can ignore) below it; you replace it once in `init` with `wrapper`. The control comes in a keyed `div`, or is a keyed input for a checkbox, so it keeps the focus when the hint or error around it comes and goes, as long as the wrapper leaves it under the same parent. A checkbox passes `labelBeside`, and the wrapper draws the label after it. A renderer that skips calling `wrap` renders everything itself.

Custom renderers also connect the visible label to the control and distinguish default, hover, focus, filled, and error states. Every action must be keyboard-accessible. OmegaForm's CSS applies a consistent focus indicator on its own controls, and the application extends it to every interactive element on the page.

Default CSS lives in a single file, imported separately: `data-omega-form` attributes, `--omega-*` variables, state driven by ARIA and `data-*` attributes. The [design of `omega-form.css`](2026-12-23-omega-css-design.md) has the details. Skipping the import yields unstyled but working HTML.

## Automatic labels

Today: `useErrorLabel` in [`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts), used by [`OmegaInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInput.vue).

In order:

1. explicit `label` (or `labelMap` in `AutoGen`)
2. `trans` with key `{i18nNamespace}.fields.{path}`
3. `trans` with key `general.fields.{path}`
4. Schema `title` annotation
5. last path segment made readable in sentence case: `firstName` becomes `First name`

Row indices are stripped from translation keys: `users.0.name` uses `users.name`.

`Input`, `AutoGen`, `Errors`, and the `field` part all share the same function. This fixes three current flaws:

| Case | Today | New |
|---|---|---|
| `address.city` | `Address.city` | `City` |
| field in an array | index in label and translation key | `Name`, one key for all rows |
| [`AutoGen`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaAutoGen.vue) without `labelMap` | raw path | shared rule |

## Errors

Today: [`OmegaErrorsInternal.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaErrorsInternal.vue) for the summary, [`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts) for collection, [`validation/localized.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/localized.ts) for messages.

- Schema validates the whole draft on submit. While there are no visible Schema errors, typing only updates the draft.
- After a failed submit, every value change revalidates the Schema as long as errors remain to be fixed. Only messages on paths already in error are updated, both on the field and in the summary. An error may depend on another field. New errors wait for the next submit or an applicable blur.
- On blur, only an edited field that drives the UI is validated, such as a filter or branch selector. Only that field's errors are shown and rechecked on subsequent edits until fixed. A field drives the UI when `validateOnBlur: true` is set on `Input` or `field`; a `_tag` always does. Decided by Davide on 2026-12-18.
- The field displays the first error in text. The control gets `aria-invalid` and references the message via `aria-describedby` while it is visible.
- **Summary (`Errors`):** always sits at the end of the form, right before the buttons (Davide, 2026-12-18). It holds one entry per field, with the first error and a link (`<a href="#id">`) that moves focus to the control via its `id`. It is not a second `<label for>`, as today: two labels on the same input double its accessible name ("Name Name"), and a label is not keyboard-focusable. Errors on unrendered fields, and on fields drawn with the `field` part (which does not register), still appear as text with the automatic label. Errors without a path appear as general errors. The summary registers with `Form` and has `tabindex="-1"` so it can receive focus.
- **Union with no branch:** when `_tag` is missing or unknown and no branch applies, the error is reported on `X._tag`, where the select lives, not on the union.
- **Messages:** validation produces language-independent issues (`ValidationIssue`), formatted on read through `trans` (either a translator function or a typed `Messages` dictionary covering all `form.*`, `validation.*`, and `<namespace>.fields.*` keys) with plain-English actionable defaults. Formatting on read keeps the decoder's `WeakMap` cache valid across runtime locale switches.
- Focus keeps errors visible and does not trigger validation. After an invalid submit the form moves focus to the summary if one is rendered, otherwise to the first invalid control (Davide, 2026-12-21).
- The UI hides server errors via `rejections` when the affected value changes. Reset restores the initial draft, clears submit attempts, and drops server messages from the previous draft, including any that arrive later. A new valid submit clears all of them, as Davide decided on 2026-12-18: the form runs `save`, so it knows when a new response arrives.

## Behaviors to keep

- **Emptied field** (`handleChange` in [`OmegaInternalInput.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaInternalInput.vue)): becomes `null` if the Schema allows null, `undefined` if it allows undefined; the key disappears if it is `optionalKey`; otherwise it keeps the empty value.
- **Nullable struct:** when a child is filled in, untouched siblings get their defaults (`fillNestedDefaults` in [`meta/defaults.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/defaults.ts)).
- **Output:** state keeps the `Draft` even after a successful submit. Only `Submitted` delivers the decoded value (`Type`) to the parent.
- **Branch switch in a union** ([`OmegaTaggedUnion.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaTaggedUnion.vue), [`OmegaTaggedUnionInternal.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaTaggedUnionInternal.vue)): values from the previous branch remain in state; decoding drops what is not needed. A field with the same name but another type in the new branch starts again from its initial value (Davide, 2026-12-24).

## Architecture

```
core/      no imports from effect/ui
  meta       Schema AST -> metadata by path, defaults
  path       Path/At types, get, set, delete
  draft      initialization, partial edits, candidate preparation
  trans      Trans function, typed Messages dictionary, resolve/merge
  validate   candidate -> decoded value or language-independent issues
  label      label resolution
  state      pure state and transitions (change, submit, reset, rows)
  session    validation timing and decode cache
ui/
  Form       headless component, state provider
  Input      reader: resolves the type and calls the renderer
  Errors     reader: summary
  Status     reader: saving status live region
  AutoGen    reader: field list
  inputs     default renderers, a record typed by Builtins
  omega-form.css
init.ts      registry and make
```

[`meta/`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/) and [`validation/`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/) are adapted from the existing code (roughly 1,150 lines).

### How the pieces talk

Effect UI already provides the equivalent of `provide/inject(OmegaFormKey)` ([`useOmegaForm.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/useOmegaForm.ts)) and `registerField` ([`errors.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/errors.ts)):

```ts
// Form
shares: {
  value: ({ model, collected, props }) => ({ ...model, errors, trans, fields: collected }),
  schema: Shared,
  receives: ["ChangedField", "LeftField"],
  collects: { schema: FieldInfo }          // path, label, id
}

// Input
reads: { form: { provider: Form, report: (_m, props, id) => ({ path, label, id: id("control") }) } }
update: ($, m) => $.send(Form, Message.ChangedField({ path: $.props.path, value: m.value }))
```

An input writes directly into the form that contains it. The provider takes the name passed to `make`, so using an `Input` outside its `Form` is a compile-time error at mount, and multiple forms coexist on the same page.

The form decodes the entire draft at most once per revision, on submit or while fixing already-shown errors. Readers share the result. After an edit, the previous result no longer certifies the new draft. Neither reading `isValid` nor rendering triggers a decode. The decoded result stays private to the form instance and outside the serializable Model. Once delivered with `Submitted` it is forgotten, and a new submit of the same draft decodes again: the recipient may have mutated it (`Date`) or wiped it (`Redacted`).

### Submit

Today: [`submit.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/submit.ts).

Native submit also works with Enter in single-line inputs. Enter keeps its role in textareas, text composition, and suggestion lists. Multi-step forms always end with an editable review step before final confirmation.

As in Vue with `onSubmit`, saving belongs to the form so it knows when saving starts and how it ends: `save`, in `make`, receives the decoded value and returns a `Command`. Decided by Davide on 2026-12-18. If it fails with `Rejected({ errors })`, with `{ path, message }` entries and an empty path for general errors, the form shows them. If it succeeds, it emits `Submitted` with the result. Without `save`, for example in a filter form, it immediately emits `Submitted` with the decoded value. While saving, a second submit does nothing. The same holds after a reset, which restores initial values immediately while waiting for the response: a refusal is ignored, while a success still emits `Submitted`. Therefore `save` must always finish with either a success or `Rejected`: timeouts must be converted into `Rejected`, and likewise interrupts, which Effect UI does not report.

While saving, inputs are disabled and the submit button is in a loading state: it has `aria-disabled="true"` rather than `disabled`, stays keyboard-focusable, and `Status` explains in text what is happening. Decided by Davide on 2026-12-18. Because the browser drops focus from a field that becomes disabled, the form moves focus to the button, and after a refusal moves it to the summary, or to the first invalid field if the form has no summary. If the user moved focus elsewhere in the meantime, it is left alone.

### Secret fields

What reaches the frontend is not secret: a `Redacted` field is shown as plain text, including in server-sent state. Masked characters only appear when choosing `kind: "password"`. Decided by Davide on 2026-12-18.

In the draft, and thus in the Model, a secret field holds the typed text in plain text. `Redacted` is created only during decoding, with the Schema's `label` (today [`meta/redacted.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/redacted.ts)). Decided by Davide on 2026-12-17, replacing the earlier rule that kept `Redacted` in the Model as well. Error messages never show a secret's value: `<redacted>` appears in its place, even when the error comes from another member of the same union. `Form` uses `restore: false`.

## Initial checks to keep in the project

The original spikes on `effect` 4.2.1 were discarded. At project startup, rebuild those proofs as versioned tests with `strict` and `exactOptionalPropertyTypes` enabled (the second option was off in the spikes). Keep already-proven cases distinct from new regression checks.

| Area | To reproduce from the spikes | New regression cases |
|---|---|---|
| Core | Metadata, defaults, and validation with the small adaptation removing the effect-app dependency | Absent key vs explicit `undefined`, reset of nested values, date encoded as string and decoded as `Date` |
| Types | Component generated from a generic Schema, valid nested paths, rejection of nonexistent paths and unregistered types | `rating` on optional/nullable numbers, rejection on strings and numeric literal unions, rejection of `change("3")` and incompatible overrides |
| Rendering | `init`, registry, built-in renderers, renderer with local state, and `Errors` summary | Replace `3` with `-`, attempt submit and verify `-` stays with no emissions. Complete with `-2` and submit again. Expect a single `Submitted` with `-2` |
| Composition | Fixed-row struct array, tagged union branch switch, and two forms on the same page | Adding and removing rows with local state, distinguishing unions with identical tags at different paths, and verifying isolation between instances |

Run type and behavior tests in CI on every change, including Effect upgrades. Keep the following benchmark scenario in the repository as well.

### Initial 100-field benchmark

Run it as soon as `Form`, `Input`, and `Errors` work, before implementing the rest of the v1 renderers. It decides whether state sharing across components is viable.

1. Mount a production build in a browser with 100 initially empty string fields requiring at least one character, a summary, and an `isValid` reader. Use the same Schema and initial values on every run.
2. After warmup, alternate typing and deleting in the same field for 100 edits, waiting for the DOM update between edits. Repeat after an invalid submit, with errors visible.
3. For each phase record median and p95 time from event to DOM update, number of full-form decodes, and number of renderer runs per edit. Note browser, machine, Effect version, and run command alongside the results.
4. Verify with an automated test that typing triggers no decodes before the first error and after the last error is fixed. On submit and during fixes there must be at most one full decode per revision, even with 100 readers. Include an error resolved by editing a different field. If an edit re-runs all renderers, try restricting updates to fields whose value, metadata, or errors changed and repeat the measurement.

Keep the first measurement as a baseline for future comparisons. Agree on the latency threshold using the collected data, keeping execution times separate from the decode-count constraint.

## Risks, to tackle first

1. **Performance:** sharing state could re-render every reader on every edit. Run the [initial benchmark](#initial-100-field-benchmark) before expanding the registry.
2. **Array rows** (today [`OmegaArray.vue`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/OmegaArray.vue)): adding and removing rows need stable keys, not indices, otherwise a stateful renderer transfers state to the wrong row.
3. **Union metadata** ([`meta/walker.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/meta/walker.ts)): today it is indexed by `_tag` alone. Two unions with the same tag in the same Schema collide: index by path and tag.
4. **Schema AST** ([`validation/localized.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/validation/localized.ts)): select messages rebuild nodes with positional constructors, which are fragile across upgrades. Prefer an error formatter.
5. **Types:** `Path` on deep or recursive Schemas can slow down the compiler. Needs a depth limit and a type test.

## Testing

- `core/`: pure unit tests.
- `Input`, `Errors`: `Scene`, with form state provided by the test.
- Full form: `Play`, because `Scene` does not run headless components' `update`.
- Types: `@ts-expect-error` cases on paths, input types, and output value.

The [35 existing test files](../../../../effect-app/libs/packages/vue-components/__tests__/OmegaForm/) (142 cases) mount Vue and cannot be reused directly: they serve as a specification to translate, excluding persistence, dialog, and Vuetify tests.

## Left to the implementer

- Package name and build setup.
- How `AutoGen` renders arrays and unions: decided on 2026-12-24, in the [design of AutoGen](2026-12-24-autogen-design.md#what-it-draws). A list becomes rows with "Remove" and "Add another", a union the radio buttons of its tag followed by the fields of the branch, and sections are siblings rather than nested `<fieldset>` elements.

## To remember for later

When porting persistence: in [`persistency.ts`](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/persistency.ts) the `banKeys` option appears inverted, i.e., it saves only the banned keys.

## References

- Current OmegaForm: [source](../../../../effect-app/libs/packages/vue-components/src/components/OmegaForm/), [tests](../../../../effect-app/libs/packages/vue-components/__tests__/OmegaForm/), [stories](../../../../effect-app/libs/packages/vue-components/stories/OmegaForm/)
- [Previous refactor design](../../../../effect-app/libs/packages/vue-components/docs/superpowers/specs/2026-04-27-omegaform-refactor-design.md)
- [Effect UI guide](https://github.com/Effect-TS/effect/tree/main/ai-docs/src/90_ui): `03_headless`, `05_state`, `06_forms`, `11_kit`
- [Effect UI announcement](https://effect.website/blog/effect-ui)
