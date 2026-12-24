# Arrays and Unions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `array(path)` and `tag(path)` in the `view` of a form, with rows that keep their state, focus and errors.

**Architecture:** the core learns three things: a path that names a row by its key, errors that follow their row, and fields that restart when a branch can't hold their value. The form adds two parts on top, and turns the paths of rows into indexes wherever it reads or writes. A command moves the focus after the render, as `FocusErrors` does.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1, `vitest` 5.1.2 with Playwright's Chromium, Storybook 11.

**Spec:** [2026-12-24-arrays-unions-design.md](../specs/2026-12-24-arrays-unions-design.md). Its examples and tables aren't repeated here.

**Tried on `effect` 4.2.1 before writing:**

- A part can't set a key: it throws. `View.wrapPart`, as for `submit`, sets it from outside, and works.
- With an index in the path, an `Input` is drawn from scratch when its row moves, even in a row with a key. With the row's key in the path, it isn't.
- `` `${row.path}.name` `` compiles, nested lists included, and a field that doesn't exist doesn't.
- `Renderer.Refs.lookup` waits for the render, so a command can focus an element added by the same update.
- `$` has no `id` in `init` and `update`: only `parts`, `view` and `report` can make one.
- `Usable` can look at one branch at a time, for unions with a `_tag`, the only ones whose branch the form can tell: the types below compile, the 1000-field schema included, and the 533 tests pass. In Chromium an `address` that is text in one branch and a struct in the other is drawn in both.

```ts
// path.ts
/** The value at `P` in each branch of a union with a `_tag`, one `[value]` per branch. Any other union stays whole. */
export type Each<T, P extends string> = [NonNullable<T>] extends [{ readonly _tag: unknown }]
  ? T extends unknown ? EachIn<T, P> : never
  : EachIn<T, P>

type EachIn<T, P extends string> = P extends `${infer Head}.${infer Rest}` ? Each<Member<T, Head>, Rest>
  : [Member<T, P>]

// renderer.ts
type InBranch<B, Reg, T, O> = B extends [infer V]
  ? [NonNullable<V>] extends [never] ? false : Takes<NonNullable<V>, Reg, T, O>
  : never

export type Usable<E, P extends string, Reg, T, O = never> = P extends unknown
  ? Takes<NonNullable<At<E, P>>, Reg, T, O> extends true ? P
  : true extends InBranch<Each<E, P>, Reg, T, O> ? P : never
  : never
```

## Global Constraints

- Only runtime dependency: `effect` 4.2.1. `src/core` imports nothing from `effect/ui`.
- Paths written by hand with an index work as before. `values`, `name`, labels, errors and `f.path` keep the index.
- An edit draws only the field it touches, and decodes at most once: `hundred.test.ts` stays as it is.
- "Add" and "Remove" are disabled only while the form saves.
- Few comments: only the non-obvious why, one line. None in stories and tests.
- Docs in English, with an example for every point.
- Branch `feat/arrays-unions`. Every task ends with `pnpm verify` green and a commit without attribution lines. No push, no merge.

## Review Focus

1. **A row goes while another holds unfinished text**, such as `1,`: the text stays with its row. Task 4.
2. **A list that starts as `null` or missing**, such as `NullOr(Array)` or `NonEmptyArray`: "Add" creates the first row. Task 4.
3. **A union inside a row:** `` tag(`${row.path}.pet`) `` follows its own row after another goes. Task 4.
4. **"Remove" in a list inside a row:** the focus stays in the inner list. Task 5.
5. **Reset after a removal:** the rows come back, and "Row 2 removed" goes. Task 5.

## Files

| File | What |
|---|---|
| `src/core/draft.ts` | fields that restart, `tagAt` |
| `src/core/state.ts` | `rowPath`, `indexPath`, new keys for a list that restarts |
| `src/core/session.ts` | `addRowTo`, `removeRowFrom` |
| `src/core/{trans,validate}.ts` | the two messages about rows |
| `src/core/{index,path,shape}.ts` | exports, and the types of the paths |
| `src/ui/rows.ts` (new) | the parts of `array`, and the command that moves the focus |
| `src/ui/{form,input,field,errors,status,classes}.ts` | messages, paths of rows, link, announcement, names |
| `src/ui/renderer.ts` | an `Input` that fits one branch compiles |
| `src/ui/omega-form.css` | the look of the rows |
| `test/ui/{array,union}.test.ts`, `test/ui/array.browser.test.ts`, `test/ui/array.types.ts` (new) | behaviour, focus, types |
| `stories/rows/` (new) | the pages *Arrays* and *Unions* |

---

### Task 1: Core, changing branch

**Files:** Modify `src/core/{draft,state,index}.ts`. Test: `test/core/{draft,state,meta}.test.ts`.

**Produces:**

```ts
/** The branch the union at `path` is on. `null` without one. */
export const tagAt: (root: Node, draft: unknown, path: string) => { readonly _tag: AST.LiteralValue } | null
```

- [ ] **Step 1: Write the failing tests.** Schema: `pet: NullOr(Union([Person, Company, Other]))`, with `email: String` in Person and Company, `contact: String` in Person, `contact: Struct({ name: String, phone: String })` in Company, `x: String` in Other. Start from `{ _tag: "Person", email: "e", contact: "c" }`.

| Test | Expected |
|---|---|
| to Company | `{ _tag: "Company", email: "e", contact: { name: "", phone: "" } }` |
| to Other, then to Company | the same `contact`, and `email: "e"` |
| to Other, then back to Person | `contact: "c"` |
| `size` from `Literals(["S", "XL"])` to `Literals(["S", "M"])` | `"XL"` goes, `"S"` stays |
| a struct in both branches, with one inner field that changes type | only that field restarts |
| a list of text that becomes a list of structs | `[]` |
| `"hello"` from `String` to `DateFromString` | goes; `"2026-03-27"` stays |
| a `PendingNumber` from number to number | stays |
| a `PendingNumber`, `1,`, from `Finite` to `Struct({ text: NonEmptyString })` | `{ text: "" }` |
| a `PendingDate` from `DateFromString` to `Struct({ from: String })`, then `from` is written | `{ from: "" }`, then what was written, in `withoutPending` too |
| `null` to a field that doesn't take it | the initial value |
| `[42, undefined]`, a row just added, between two branches with the same `Array(Number)` | stays |
| `active: true` from Boolean to Boolean, and `"yes"` from String to Boolean | `true` stays; `"yes"` becomes `false` |
| a `PendingDate` from `DateFromString` to `String` | `""` |
| a `PendingTime`, `14:`, from `NonEmptyString` to `NonEmptyString` | stays |
| `sizes: ["XL"]` to a list of `"S" \| "M"` with the default `["M"]` | `["M"]`, and its row has a new key. A list that stays keeps its keys |
| `people.0.pet._tag` changes | the rows of `people` keep their keys |
| `tagAt` on `null`, `{}`, Person, and a union at the root with path `""` | `null`, `null`, `{ _tag: "Person" }`, its tag |

  In `meta.test.ts`, `TaggedUnionLegacyWarning`: `describe` on a union of `Struct({ _tag: Literal("Legacy"), x: String })`, and of a `TaggedStruct`, never calls `console.warn`.
- [ ] **Step 2: Run them.** `pnpm vitest run --project node test/core`. Expected: FAIL, except the `meta` ones, which guard what already works.
- [ ] **Step 3: Implement.** In `settle`, when the tag changed, each field of the new branch keeps its value only if the node can hold it. What a node can hold:
  - an unfinished number, date or time is an object too: only `number`, `string` and `date` hold it, as written below, never a struct, a union, a list or `unknown`
  - structs and unions on a known branch: an object, then field by field. A union also holds `{}`
  - lists: an array whose rows all fit, else the whole list restarts. An empty row, `undefined`, fits: it is one nobody has filled in
  - `select`: one of its options. `number`: a number or a `PendingNumber`
  - `boolean`: a boolean
  - `string`: text. An unfinished date or time only when the branch left behind has a `string` there too, such as one drawn with `kind: "time"`. Else it goes: a text input would show nothing, and the submit would still report it. `date`: a `PendingDate`, or text without a `dateProblem` when `encoded` is `"iso"`, any text for `"string"`, a `Date` for `"Date"`
  - `null` and `undefined`: when `acceptsNullish` says so. `unknown`: anything else
  - A list that fits is the same array as before. In `state`, when a tag changes, a list inside that union that is another array gets new row keys, so no renderer keeps the state of a row that is gone
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): a field the new branch can't hold starts again`.

### Task 2: Core, rows

**Files:** Modify `src/core/{state,session,trans,validate,index}.ts`. Test: `test/core/{state,session,validate}.test.ts`.

**Produces:**

```ts
// state.ts. `Row.path` stays with the index.
/** `users.0.phones.1` as `users.#3.phones.#5`. */
export const rowPath: (rowKeys: RowKeys, path: string) => string
/** The other way round. `undefined` when the row is gone. A path without keys comes back as it is. */
export const indexPath: (rowKeys: RowKeys, path: string) => string | undefined

// session.ts
export const addRowTo: <E>(root: Node, decoder: Decoder<unknown, E>, session: Session<E>, path: string) => Session<E>
export const removeRowFrom: <E>(decoder: Decoder<unknown, E>, session: Session<E>, path: string, index: number) => Session<E>

// trans.ts
readonly "validation.rows.minLength": { readonly minLength: number; readonly missing: number }
readonly "validation.rows.maxLength": { readonly maxLength: number; readonly extra: number }
```

`E` extends `{ readonly path: string }`, as in the rest of the file.

- [ ] **Step 1: Write the failing tests.**
  - `state`: `rowPath` and `indexPath` on `users.1.phones.0`, both ways; after `removeRow(state, "users", 0)` the same row path gives `users.0.phones.0`, and the one of the removed row `undefined`
  - `session`, on `users: Array(Struct({ name: NonEmptyString }))`, after a failed submit with errors on rows 0 and 2:
    - removing row 1 shows them on 0 and 1; removing row 0 shows only the one on 1
    - adding a row shows no error on it, and the next submit does
    - leaving a field of the new row nobody touched shows nothing, a tag and one with `validateOnBlur` included; after a change it does. The same when the root union went from Solo to Team before the row was added
    - a field changed in row 1 still counts as changed once row 0 is gone
    - with no errors on show, adding and removing never decode
    - an error "too few" on the list goes as soon as the added row is enough
    - removing below the minimum shows nothing until the submit
  - `validate`, with `asRows`, and without it the messages of today:

| Schema and rows | Message, on the path of the list |
|---|---|
| `Array(Struct)`, `isMinLength(2)`, 0 rows | "Add at least 2" |
| the same, 1 row | "Add 1 more. You need at least 2" |
| `isMaxLength(5)`, 6 rows | "Remove 1. You can have up to 5" |
| `isBetweenLength(2, 5)`, 1 and 6 rows | the second and the third |
| `isMinLength(1)`, 0 rows | "Add at least 1" |
| `NonEmptyArray(Struct)`, missing and `[]` | "Add at least 1", on the list and not on its row 0 |
| `Array(String)`, `isMinLength(2)`, 1 row | "Add 1 more. You need at least 2" |
| `Array(Literals)`, `isMinLength(2)`, 0 rows | "Add at least 2" |
| any of them without `asRows` | "Choose at least 2", or "Enter a value" for 1, as today |
| a `trans` for `validation.rows.minLength` | gets `{ minLength: 2, missing: 1 }` |

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The errors on show move by turning their paths into row paths with the keys from before, and back with the keys from after. Then one decode keeps the errors on those paths. The paths in `edited` move the same way. For `leaveField`, only a change of the field itself counts, not one around it: its path in `edited`, or for a `_tag` the path of its union, which is what `editedPath` records.

  The core can't tell rows from checkboxes: `Array(String)` can be either. So an issue about the length of a list carries both, and its path is always the list:

```ts
{ path, key: "validation.array.minLength", params: { minLength }, rows: { key: "validation.rows.minLength", params: { minLength, missing } } }
formatIssue(issue, trans, asRows?: boolean)   // asRows picks `rows`
```
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): errors follow their row, and say how many rows are missing`.

### Task 3: `tag` in the view

**Files:** Modify `src/core/{path,shape}.ts`, `src/ui/{form,renderer}.ts`. Create `test/ui/union.test.ts`, `test/ui/array.types.ts`.

**Consumes:** `tagAt`.

**Produces:**

```ts
// shape.ts
/** `{ _tag: "Cat" } | { _tag: "Dog" }` for a union of the two, `never` for anything else. */
export type TagOf<V> = …

// path.ts
/** The value at `P` in each branch of a union with a `_tag`, one `[value]` per branch. Any other union stays whole. */
export type Each<T, P extends string> = …
// renderer.ts: `Usable` also takes a path that a renderer can edit in at least one branch

// a part of the form
tag(): TagOf<E> | null
tag<const P extends Path<E>>(path: P & …): TagOf<NonNullable<At<E, P>>> | null
```

- [ ] **Step 1: Write the failing tests**, drawing the branches with `Match` as in the spec.
  - `TaggedUnionBehavior`, at the root: branch A and not B at the start; B and not A after choosing it; submit gives `{ _tag: "A", a: "aaaa", common: "hello" }`, and `{ _tag: "B", b: 42 }` after a switch
  - `TaggedUnionBehavior`, nested and nullable: no branch at the start, then A, then B; the × "Clear Union" takes the value back to `null` and no branch is drawn
  - `IntersectionError`, on `first: "alpha" | "beta"` through `values`: the branches swap; the error on `alpha` leaves the summary after the switch; submit gives `{ first: "beta", beta: "here we go" }`
  - decision 5: from Person, with `contact` typed in its text input, to Company: the inputs `contact.name` and `contact.phone` are empty and `email` keeps its text
  - types, on `Pickup { address: String, code: String }` and `Home { address: Struct({ street: String }), code: Finite }`: `delivery.address`, `delivery.address.street` and `delivery.code` compile; `delivery` doesn't, nor a field that is `Union([String, Finite])` in both branches. The same through `NullOr`, `optionalKey`, a row and a union at the root
  - types: on `{ first: "alpha", field: String } | { first: "beta", field: Finite }`, `field` doesn't compile, and a field of the same type in both does
  - types: a branch with `_tag: Literals(["A", "B"])` next to a `C` takes one case for each of A, B, C and `null`, and compiles: `TagOf` gives one member per literal
  - types: `tag("name")` on a string and `tag()` on a struct without `_tag` don't compile; without `Dog`, and without `null`, `Match.exhaustive` doesn't compile
- [ ] **Step 2: Run them.** `pnpm vitest run --project node test/ui/union.test.ts` and `pnpm check`. Expected: FAIL.
- [ ] **Step 3: Implement.** `Each` and `Usable` as tried above. `tag` is `tagAt` on the draft.
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS, `thousand.types.ts` included.
- [ ] **Step 5: Commit** `feat(ui): the branch of a union, in the view`.

### Task 4: `array` in the view

**Files:** Create `src/ui/rows.ts`, `test/ui/array.test.ts`. Modify `src/ui/{form,input,field,classes}.ts`, `test/ui/{array.types,classes.test,hooks.test}.ts`.

**Consumes:** `rowPath`, `indexPath`, `addRowTo`, `removeRowFrom`, `rows`.

**Produces:**

```ts
// FormMessage
AddedRow: { path: Schema.String }
RemovedRow: { path: Schema.String }   // the path of the row, with its key

// a part of the form
array<const P extends Path<E>>(path: P & …): {
  readonly rows: ReadonlyArray<{
    readonly key: string
    readonly index: number
    readonly path: `${P}.${number}`   // "people.#3" at runtime
    readonly root; readonly title; readonly remove
  }>
  readonly error   // (h.p) => the element with the message, or null
  readonly add
}
```

New marks: `row`, `row-title`, `row-remove`, `row-add`. `submit` and these four share one helper for "a class of the element replaces the shared one".

- [ ] **Step 1: Write the failing tests**, on the form of the spec.
  - add, fill in and submit gives the decoded rows; remove takes out the right one
  - a renderer with local state keeps it when an earlier row goes, in `people` and in `` `${row.path}.phones` ``
  - after removing row 0: `name` is `people.0.name`, the label is still "Name", and typing writes to the right row
  - a message to a row that is gone changes nothing, and an `Input` whose row is gone, still on the page for one render, draws nothing and throws nothing
  - with 3 rows of 2 fields, an edit draws one control
  - Review Focus 1, 2 and 3
  - the row is a group named "Person 1", its button is named "Remove Person 1"; without `row.title` the button is named "Remove"
  - `Array(String)`, `isMinLength(2)`: with `array` "Add at least 2"; with `Input(h, "tags", { kind: "checkboxes", options })` "Choose at least 2". `Array(Literals)` drawn with `array` says "Add"
  - `error` draws nothing without an error, and with one describes `add`
  - while saving, `add` and `remove` are disabled
  - paths by hand, `people.0.name`, still work, in `field` too
  - classes: `c-row`, `c-row-title`, `c-row-remove`, `c-row-add`, and `mine` replaces each
  - no `console.warn` in any of them
  - types: `array("name")` and `` `${row.path}.nope` `` don't compile; `array` on a `NullOr(Array)` does
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `share` formats the errors of a list `asRows` unless an `Input` reports the path of the whole list. `Input` turns its path into the index one for everything it reads and draws, and sends messages with the one it was given. The form does the same for `field`, `array`, `tag`, the reports of the fields and the messages it receives.
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS, `hundred.test.ts` untouched.
- [ ] **Step 5: Commit** `feat(ui): rows, with parts to add and remove them`.

### Task 5: Focus, announcement, link

**Files:** Modify `src/ui/{rows,form,field,errors,status}.ts`, `src/core/trans.ts`. Create `test/ui/array.browser.test.ts`. Test also `test/ui/errors.test.ts`.

**Produces:** `"form.row_removed": { readonly row: number; readonly left: number }`, in English "Row 2 removed, 2 left". `"form.row_label": { readonly label: string; readonly row: string }`, in English "Name (row 2)". `Shared` gets `removed: { row, left } | undefined`.

- [ ] **Step 1: Write the failing tests**, in the browser and with the keyboard only.
  - every line of the focus table of the spec, with the text in `Status`
  - adding a row whose first control is a radio group focuses its first radio; a row without controls takes the focus itself
  - "Remove" isn't taken for the first control of a row that draws it first
  - Review Focus 4 and 5
  - the announcement goes at the next edit, add, submit, reset or clear, and "Saving…" wins over it
  - with too few rows, the summary has a link to "Add another person" that focuses it
  - with too few rows and no summary, a failed submit focuses "Add another person" when no control is invalid. Today the focus stays on "Save": a button can't have `aria-invalid`, so `FormFocusInvalid` skips it
  - removing the first phone of two people in a row gives "Row 1 removed, 1 left" twice, and both are announced: each removal draws a new element in `Status`
  - in `errors.test.ts`: with three empty names the summary says "Name (row 1)", "Name (row 2)", "Name (row 3)"; a phone in a person says "Number (row 2.1)", so `row` is `"2.1"`; the label above the field stays "Name"; a `label` given to the `Input` stays as written; a `trans` for `form.row_label` gets `{ label, row }`
  - two forms with the same list on one page: focus and link stay in their own
- [ ] **Step 2: Run them.** `pnpm vitest run --project browser test/ui/array.browser.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The rows and `add` carry `data-path` with their row path. The command looks for it inside the form, after the render.
  - The link needs an id that both the summary and `add` know, and `update` can't make one. So `Errors` reports a prefix made with its own `id`, and `add` builds its id on it. Without a summary `add` uses an id of the form.
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): focus and announcements when rows come and go`.

Known limits, for the TODO:

- `Input(h, "delivery.address")` compiles when `address` is text in at least one branch. Drawn outside `Match.tag`, on a branch where it is a struct it shows an empty text input. The oxlint rule `branch-input-in-match` (phase 8) refuses it.
- The same text field drawn with `kind: "time"` in one branch and as plain text in the other keeps an unfinished `14:` on a switch: the text input looks empty, and the submit says "Enter a time like 14:30". The core doesn't know the `kind`. Typing in the field, or two names, avoids it.
- A union told apart by another field, such as `first`, keeps every value on a switch, also one whose type changes: decision 5 follows `_tag`.
- Effect checks the length of a list only when its rows are valid. With 1 empty row out of 2, the first submit says "Enter a value", and the next one "Add 1 more".
- A list drawn without `add` gets a link in the summary that goes nowhere. The types can't refuse it: what a view requires only adds up, so they can't say that `add` is missing. The oxlint rule `require-add-with-rows` (phase 8) warns about it.

### Task 6: Look, pages, TODO

**Files:** Modify `src/ui/omega-form.css`, `test/ui/css.browser.test.ts`, `stories/styling/{parts,classes}.mdx`, `TODO.md`, the main design. Create `stories/rows/{rows.stories.ts,arrays.mdx,arrays.ts,unions.mdx,unions.ts}`.

- [ ] **Step 1: Failing CSS tests:** `row-remove` and `row-add` at least 44px high, a focus ring on a focused row, no horizontal overflow at 320px.
- [ ] **Step 2: The CSS**, with the existing tokens only: a border and `--omega-space-3` of padding on `row`, `row-title` as a label, the two buttons quieter than `submit`.
- [ ] **Step 3: *Arrays***, each point with its example: the first list, what `row.path` is and how to read a value, nested lists, lists of text, too few rows and how to change the text, focus and why `Status(h)`, classes.
- [ ] **Step 4: *Unions***, the same: radio buttons and `Match`, what `tag` returns at each moment (just opened: `null`; Cat chosen: `{ _tag: "Cat" }`; after the ×: `null`), a union at the root, a nullable one with its ×, what stays and what restarts on a switch, a union told apart by another field, and a field with two types, the `delivery.address` of Pickup and Home.
- [ ] **Step 5: *Parts* and *Classes*** with the four names, and the table of parts in the main design with `array`, `tag` and `row.path`.
- [ ] **Step 6: Look at it** in Storybook, light and dark, at 320px, and with VoiceOver on add and remove. If VoiceOver can't be tried here, the summary to Davide says so.
- [ ] **Step 7: `TODO.md`:** phase 6 done, the known limits. The three oxlint rules are already in phase 8.
- [ ] **Step 8: Run `pnpm verify`, `pnpm build-storybook` and `pnpm bench rows`.** The p95 at 100 fields stays within 2 ms (decision 7). Commit `docs: arrays and unions`.

## After the tasks

`/chicazzotelhachiesto`, `/poteto`, `/codex-review-chat`, in this order, each with its findings closed before the next. The outcome goes in `TODO.md`. Then stop: push and merge only when Davide asks.
