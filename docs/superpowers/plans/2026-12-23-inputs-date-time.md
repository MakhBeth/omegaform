# Inputs 4.4: `date` and `time` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a date is typed in three inputs (Day, Month, Year) and a time in one that understands many formats. A date or a time that is incomplete or doesn't exist never leaves the form.

**Architecture:** the draft holds the text the Schema expects (`2026-03-27`, `14:30`), or a `PendingDate` / `PendingTime` with what was typed while it isn't one yet. Both are objects, which text schemas refuse, so the usual single decode stops them and `validate` says what to fix. Only a schema that explicitly recovers from a failed decode, with `catchDecoding`, replaces them with its own value, as it already does with an unfinished number. The core also reads the text of a date before Effect does, since Effect turns 31 February into 2 March. The renderers keep the exact text in a small component, as `number` does.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1 (`effect/ui`, `effect/ui/html`), `vitest` 5.1.2 with `@effect/vitest`, Playwright.

**Spec:** [2026-12-16-omegaform-effect-ui-design.md](../specs/2026-12-16-omegaform-effect-ui-design.md), *From draft to submit*, *Input selection* and *Renderer contract*; [UX principles](../../../README.md#ux-principles); [plan 4.4 in the TODO](../../../TODO.md#plan-44-date-and-time) with decision 8.

**Tried before writing**, in a throwaway copy of the project:

- `Schema.DateFromString`, with the clock in Rome: `2024-02-31` and `2024-02-31T00:00:00Z` decode to 2 March, `2024-05` to 1 May, `2024` to 1 January, `2024-1-5` and `12/25/2024` to local midnight, the day before in UTC.
- A `PendingDate` is refused by `DateFromString`, `NullOr`, `optional`, a decoding default, `RedactedFromValue`, `Redacted(String)`, a plain `String` and inside a list, always on the right path and with its own message.
- In Chromium: `05`, `03`, `2026` stay as typed and submit 5 March 2026; three `input` events in one task, as from autofill, keep all three texts; a failed submit without a summary focuses the part to fix.
- The new members of `Field<V>` and `Builtins` compile, 1000-field schema included. The 74 browser tests and `hundred.test.ts` pass. Four Node tests change on purpose: they are named in the tasks.
- The rule that recognizes a `DateFromString` holds on 19 ways to write one (checks, nullable, optional, secret, every default with both encoding strategies, around and inside `NullOr`) and leaves alone 5 dates with a format of their own.

## Global Constraints

- Only runtime dependency: `effect` 4.2.1, exact version. `src/core/` doesn't import from `effect/ui`.
- `strict` and `exactOptionalPropertyTypes` on. No `any` in public signatures.
- Renderers draw from their props only: `test/ui/hundred.test.ts` stays green.
- Default texts in English, always replaceable through `trans`.
- `<input type="text">`, never `type="date"` or `type="time"`. No `placeholder`.
- Typed text is never rewritten, and the focus never moves by itself from one part to the next.
- Few comments: only the non-obvious why, one line. A `// SAFETY:` comment before every type assertion.
- Work on the branch `feat/date-time`. Every task ends with `pnpm verify` green, `pnpm lint:anti-slop` with no errors beyond the 4 already on `main`, and a commit without attribution lines.

## Choices of this plan

**Dates**

- **`Schema.DateFromString` gets the three inputs by itself.** The defaults that wrap it don't change that. A date with a text format of its own (`String` decoded to a `Date` by a hand-written transformation) keeps the text input: three inputs would write `2026-03-27` where the schema wants something else, and only that schema knows which texts are valid. `Schema.Date` stays refused by the compiler, as today.
- **`kind: "date"` also works on a plain `Schema.String`**, which then receives `2026-03-27`. What people type is checked as any date. An initial value nobody edited is the schema's to judge, as with every text field: it is shown and sent as it is, so whoever can't trust it puts a pattern on the field.
- **A `DateFromString` only accepts text that starts with a real year, month and day**, wherever it comes from. `2024-1-5` counts as 5 January, the date on screen, instead of Effect's local midnight. `12/25/2024` is refused.
- **Initial text that isn't a date is shown whole in Day**, never hidden behind three empty inputs.
- **The message says what to fix**, one thing at a time: what is missing, then month, year, day. For 31 February 2026 it is "Enter a day from 1 to 28".
- **The year takes 4 digits.** `26` is not guessed.
- **Only the parts to fix are marked** with `aria-invalid`. When the date itself is fine, as with a limit or a server error, all three are.
- **The field's `id` sits on the first part to fix, else on Day.** The label, the summary link and the focus after a failed submit all lead there.
- **A time in the initial text is kept until someone edits the date**, then it goes: the field writes the date only.
- **Limits get their messages** ("Enter 1 January 2027 or later"): today they say "Enter a valid value". They name a day that is accepted: with a minimum at noon of 1 January, midnight of that day is too early, so it is "Enter a date after 1 January 2027".

**Times**

- **`kind: "time"`, on a text field, writes `HH:mm`.** `9` is 09:00 and `2` is 02:00: without am or pm the 24-hour clock applies. `24:00` is 00:00.
- **On leaving the field, the time understood shows next to it** when the text says it another way: `02:00` next to `2`, so that who meant 14:00 notices (Davide, 2026-12-23). The text itself stays `2`. Screen readers hear it too. It goes as soon as people type again.
- **Ambiguous text is not guessed:** `9:5`, `14am` and `14:30:15` stay on screen with "Enter a time like 14:30".
- **An initial value that isn't `HH:mm`**, such as `14:30:00`, is shown and sent as it is until someone edits it. The schema judges it, as for a date on a plain string.

**Both**

- **`values` leaves out an unfinished date or time**, as if the field were empty. Its type says `string` there, and an object would break who reads it.

**Left out:** month names (`march`), another order of the parts, a whole date pasted into Day, 12-hour display. Each can be added later without changing what the draft holds.

## Review Focus

1. Autofill writes the three parts in one task: none is lost. → Task 2
2. `initial` from a server with 31 February: it is shown, and the submit refuses it. → Tasks 1, 2
3. `initial` with `2024-01-01T10:30:00.000Z`: shows 1, 1, 2024 and submits the same instant when untouched, in any time zone. → Tasks 1, 2
4. A view that reads `values.born` while the date is half typed gets `undefined`. → Task 1
5. A form that is saving, or `attrs: { readonly: "" }`: nothing can be edited, and a `readonly` date can still be reached and copied. → Tasks 2, 3

## Files

| File | Responsibility |
|---|---|
| `src/core/date.ts` (new) | reads, writes and checks a date; the two pending values |
| `src/core/time.ts` (new) | reads a time |
| `src/core/meta.ts` | tells `DateFromString` from a date with its own format |
| `src/core/draft.ts` | the candidate of a date; `withoutPending` |
| `src/core/validate.ts`, `src/core/trans.ts` | the new messages and texts |
| `src/ui/renderer.ts`, `src/ui/input.ts` | what the renderers receive |
| `src/ui/form.ts` | `values` without pending dates and times |
| `src/ui/inputs/date.ts`, `src/ui/inputs/time.ts` (new), `src/ui/inputs/index.ts` | the renderers, `builtins`, `detect` |
| `test/core/date.test.ts`, `test/core/time.test.ts`, `test/ui/date.test.ts`, `test/ui/date.browser.test.ts` (new) | tests |
| `stories/inputs/dates-and-times.ts`, `.mdx` (new) | the story |

---

### Task 1: Dates in the core

**Files:** Create `src/core/date.ts`, `test/core/date.test.ts`. Modify `src/core/meta.ts` (`DateMeta`, `Source`, `sourceOf`, `membersOf`, `describeLeaf`), `src/core/draft.ts` (`prepareLeaf`), `src/core/validate.ts`, `src/core/trans.ts`, `src/core/index.ts`, `src/ui/form.ts` (`values`), `src/ui/inputs/index.ts` (`detect`). Test: `test/core/meta.test.ts`, `draft.test.ts`, `validate.test.ts`

**Interfaces — Produces:**

```ts
// core/date.ts
export const DateParts: Schema.Struct<{ day: Schema.String; month: Schema.String; year: Schema.String }>
export type DateParts = typeof DateParts.Type
export type DatePart = keyof DateParts
export interface DateProblem {
  readonly key: "validation.date.missing" | "validation.date.day" | "validation.date.month" | "validation.date.year"
  readonly params?: Params
  /** The parts to fix. */
  readonly parts: ReadonlyArray<DatePart>
}
export const dateProblem: (parts: DateParts) => DateProblem | undefined
/** `YYYY-MM-DD`, or `undefined` when there is a problem. */
export const writeDate: (parts: DateParts) => string | undefined
/** Without leading zeros in day and month. Text that isn't a date goes whole in `day`. */
export const readDate: (text: string) => DateParts
export const pendingDate: (parts: DateParts) => PendingDate      // { _tag: "PendingDate", parts }
export const isPendingDate: (value: unknown) => value is PendingDate
export const pendingTime: (text: string) => PendingTime          // { _tag: "PendingTime", text }
export const isPendingTime: (value: unknown) => value is PendingTime

// core/draft.ts
export const withoutPending: (draft: unknown) => unknown

// core/meta.ts: "iso" is the text of `Schema.DateFromString`, "string" one with a format of its own
readonly encoded: "iso" | "string" | "Date"
```

| Key | Params | English |
|---|---|---|
| `validation.date.missing` | `day`, `month`, `year`: booleans | "Enter the year"; "Enter the day and the year" |
| `validation.date.month` | | "Enter the month as a number from 1 to 12" |
| `validation.date.year` | | "Enter the year with 4 digits" |
| `validation.date.day` | `last` | "Enter a day from 1 to 28" |
| `validation.date.min` | `minimum` (`YYYY-MM-DD`), `isExclusive` | "Enter 1 January 2027 or later"; "Enter a date after 1 January 2027" |
| `validation.date.max` | `maximum` (`YYYY-MM-DD`), `isExclusive` | "Enter 1 January 2027 or earlier"; "Enter a date before 1 January 2027" |
| `validation.time.expected` | | "Enter a time like 14:30" |

- [ ] **Step 1: Failing tests in `test/core/date.test.ts`**

| Function | Cases |
|---|---|
| `dateProblem`, as day/month/year | `5/3/2026`, `" 05 "/03/2026`, `29/2/2024` → none. `""/5/""` → missing, parts day and year. `31/2/2026` → day, `last: 28`. `31/2/2024` → `last: 29`. `29/2/1900` → `last: 28`. `31/4/2026` → `last: 30`. `0/1/2026`, `x/1/2026` → day, `last: 31`. `1/13/2026`, `1/march/2026` → month. `1/1/26` → year. `40/13/26` → month only |
| `writeDate` | `5/3/2026` → `2026-03-05`; `31/2/2026` → `undefined` |
| `readDate` | `2024-01-05`, `2024-1-5`, `2024-01-05T10:30:00.000Z` → 5, 1, 2024. `2024-02-31` → 31, 2, 2024. `2024-05` → "", 5, 2024. `2024`, `12/25/2024`, `nope` → the whole text in day, the others empty. `""` → three empty parts |

- [ ] **Step 2: Failing tests of the rest of the core**
  - `meta.test.ts`: `encoded` is `"iso"` for `DateFromString`, alone and with `NullOr`, `optional`, `optionalKey`, a check and `RedactedFromValue`; with `withDecodingDefault`, `withDecodingDefaultKey`, `withDecodingDefaultType` and `withDecodingDefaultTypeKey`, with `encodingStrategy: "omit"`, and around `NullOr(DateFromString)`; and for `dateFromBounded`, already there, which passes the text through.
  - `meta.test.ts`: `encoded` is `"string"` for two schemas that also take a year and month, `"2024-05"`, by adding `-01`: one encodes back to `"2024-05"`, one with `SchemaGetter.passthrough()`. The same with a `withDecodingDefaultKey` on them, and for one that turns `25/12/2024` into ISO text, leaves any other text alone and encodes with `passthrough()`. Update the expectations of `follows what the form edits, the encoded side` and `follows every step of a chained transformation`.
  - `draft.test.ts`, `withoutPending`: a pending date and a pending time lose their key at any depth, a row becomes `undefined`, a `PendingNumber` stays, and a draft without any comes back as the same object.
  - `validate.test.ts`, `stops a date that is incomplete or doesn't exist`: `pendingDate` 31/2/2026 gives `validation.date.day {"last":28}` on `DateFromString`, `NullOr`, `optional`, `withDecodingDefault`, `withDecodingDefaultKey`, `RedactedFromValue`, `Schema.String` with a pattern, and on `days.1` in a list. The texts `2024-02-31`, `2024-02-31T00:00:00Z`, `2024-05` and `12/25/2024` fail too, `2024-02-31` also with `withDecodingDefaultKey`, with its `omit` strategy, and with that default around `NullOr`.
  - `validate.test.ts`: `2024-1-5` decodes to `2024-01-05T00:00:00.000Z`; `2024-01-01T10:30:00.000Z` to that instant; `"2024-05"` still decodes with both year and month schemas, and `25/12/2024` with its own. In `turns the text of a date into a Date`, `nope` now gives `validation.date.missing` for month and year.
  - `validate.test.ts`: the five date checks (`isGreaterThanDate`, `isGreaterThanOrEqualToDate`, `isLessThanDate`, `isLessThanOrEqualToDate`, `isBetweenDate` on both sides and exclusive) give the key of the table, and the English text for one of each. At noon of 1 January 2027 both minimums say "Enter a date after 1 January 2027" and both maximums "Enter 1 January 2027 or earlier".
  - `form.test.ts`: `values.born` is `undefined` while the draft holds a `PendingDate`, set through a custom `renderer<string>`.

- [ ] **Step 3: Run and see them fail.** Run: `pnpm exec vitest run --project node test/core test/ui/form.test.ts`. Expected: FAIL (no `date.ts`)

- [ ] **Step 4: Implement.**
  - `dateProblem` trims each part. Last day of a month: day 0 of the next one, through `setUTCFullYear`, since `Date.UTC` moves years below 100.
  - `meta.ts`, in `sourceOf`, at every encoding it follows (the last one wins): a date is `"iso"` when `ast.encoding` has a link whose transformation is `SchemaTransformation.dateFromString`, and every link after it leaves text alone. When `ast` is a union with an encoding of its own, as with a default around `NullOr`, its members say whether it is a date, and every link has to leave text alone.
  - A link leaves text alone when its `decode` getter has the `_tag` `"Passthrough"`, or `"TransformOptionalEffect"`, the one of Effect's defaults, and gives `2024-02-31` back unchanged. Any other one makes the date a `"string"`: trying sample texts on it proves nothing about the rest. The encoding side doesn't count, since a default with `omit` changes it.
  - `prepareLeaf`, on an `"iso"` date holding text: with a problem it hands over `pendingDate(parts)`, which the schema refuses; with a time (`T…`) the text as it is; else `writeDate(parts)`. The draft doesn't change.
  - `validate.ts`: `InvalidType` and `AnyOf` look first whether their own `input` is a pending value. Not the draft: a secret and a refused text exist only in the candidate. A message written in the schema still wins.
  - Limits, for a date typed at midnight UTC: when the bound has a time after midnight, a minimum counts as exclusive and a maximum as inclusive, whatever the check says.
  - Dates in English: `Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })`, created once.
  - `form.ts`: `values` goes through `withoutPending`.
  - `detect` keeps `"string"` for `"iso"` until Task 2.

- [ ] **Step 5: Run and see them pass**, also with `TZ=America/New_York` and `TZ=Asia/Tokyo` in front. Expected: PASS

- [ ] **Step 6: Verify and commit.** `pnpm verify && pnpm lint:anti-slop`, then `git commit -m "feat(core): stop dates that are incomplete or don't exist"`

### Task 2: The three inputs of a date

**Files:** Create `src/ui/inputs/date.ts`, `test/ui/date.test.ts`, `test/ui/date.browser.test.ts`. Modify `src/ui/renderer.ts`, `src/ui/input.ts`, `src/ui/inputs/index.ts`, `src/core/trans.ts`, `src/init.ts`. Test: `test/ui/renderer.types.ts`, `test/ui/renderer.test.ts`

**Interfaces — Consumes:** `DateParts`, `dateProblem`, `readDate`, `writeDate`, `pendingDate`, `isPendingDate` from Task 1.

**Interfaces — Produces:**

```ts
// Field<V> gains
/** What was typed of a date that isn't one yet. `value` is `undefined` meanwhile. */
readonly pendingParts: DateParts | undefined
readonly pendingDate: [V] extends [string] ? (parts: DateParts) => InputMessage : never
/** The names of the three inputs. */
readonly dateLabels: DateParts
// Builtins gains  Record<"date", Renderer<string>>
// trans keys: "form.day" "Day", "form.month" "Month", "form.year" "Year"
export const dateInput: Renderer<string>
```

`Input` computes `dateLabels` with `form.trans` when the kind is `date`. Every other field gets one shared English object, as with `noTexts`, so that it compares equal on every edit. `init.ts` exports `DateParts`. `detect` gives `"date"` for `"iso"`.

What it draws:

```html
<fieldset data-omega="date" aria-labelledby="{labelId}" aria-describedby="{hint, error and tip}">
  <div>
    <label id="{id}-day-label" for="{id of the input}">Day</label>
    <input type="text" inputmode="numeric" id="…" name="{path}.day" aria-labelledby="{id}-day-label"
           aria-required aria-invalid aria-describedby="{errorId}">
  </div>
  <!-- month, year -->
</fieldset>
```

- `aria-labelledby` on the input leaves out the wrapper's label, whose `for` points there too: the group already says it.
- `aria-invalid` and the input's own `aria-describedby` only on the parts to fix.
- `id`: the field's on the first part to fix, else on Day; the others get `{id}-month` and so on.
- From `attrs`, `inputmode`, `enterkeyhint`, `readonly`, `form`, `tabindex` and `aria-required` go on each input, `autofocus` on Day, `autocomplete: "bday"` becomes `bday-day`, `bday-month`, `bday-year`. `type`, `placeholder`, `size`, `list` and other `autocomplete` values are dropped. The rest goes on the fieldset. `disabled` disables the fieldset, `readonly` doesn't.

- [ ] **Step 1: Failing type tests** in `renderer.types.ts`. Compile: a `DateFromString` and a `NullOr` of it without `kind`; `kind: "date"` on a `Schema.String`; a `date` override with `renderer<string>` calling `pendingDate`. `@ts-expect-error`: `kind: "date"` on a number, on a closed list and on `Schema.Date`; a `date` override with `renderer<number>`.

- [ ] **Step 2: Failing tests in `test/ui/date.test.ts`**

| Test | Expectation |
|---|---|
| `draws three named inputs in a group` | the HTML above; labels from `trans` |
| `submits the date typed` | `05`, `03`, `2026`: texts unchanged, emits 5 March 2026 at midnight UTC |
| `keeps an unfinished date through a failed submit` | `31`, `2`, `2026`: nothing emitted, texts unchanged, "Enter a day from 1 to 28", only Day invalid |
| `asks for a required date left empty` | "Enter a value", as every empty field; the three parts invalid, id on Day |
| `follows the correction` | then `28` in Day: the error goes, and the submit emits |
| `marks the whole date for a limit` | 1/1/2020 with a minimum: all three invalid, id on Day |
| `empties` | clearing the three parts of a nullable field emits `null`; three parts of only spaces do the same |
| `a reset takes the text away` | from 2024-01-05: after `7` in Day, and after clearing Month, a reset shows 5, 1, 2024. On a field empty from the start, after `7` in Day a reset, and in another run `clear`, shows three empty inputs, and `3` typed in Month then gives only month 3 |
| `shows the date of a date-time` | `2024-01-01T10:30:00.000Z`: 1, 1, 2024, submits that instant; `2024-02-31`: 31, 2, 2024, refused |
| `hides nothing it can't read` | `nope` in Day, refused; on a plain `Schema.String` with `kind: "date"`, `nope` in Day and sent untouched, refused with a pattern |
| `asks the browser for a birthday` | `autocomplete: "bday"` on the three inputs |
| `can't be edited while readonly or saving` | `readonly` on each input and no `disabled`; saving disables the fieldset |

  In `renderer.test.ts`, `tells an encoded date from an unknown value` now expects the `date` override.

- [ ] **Step 3: Failing tests in `test/ui/date.browser.test.ts`**
  - Three `input` events in one task keep the three texts.
  - Typing `05` leaves the focus on Day.
  - A failed submit without a summary, year missing, focuses Year. With a summary, the link focuses Year.
  - Enter in a part submits. Enter that confirms an IME composition doesn't: same `cdp()` helper as `number.browser.test.ts`.
  - With `validateOnBlur`, going from Day to Month shows nothing; leaving the group shows the error.

- [ ] **Step 4: Run and see them fail.** Run: `pnpm check; pnpm exec vitest run test/ui/date`. Expected: FAIL (unknown kind `date`)

- [ ] **Step 5: Implement.**
  - The component's model is the last `DateParts` typed. On screen: `pendingParts`; else the model while `writeDate(model)` is a date and equals the one in the draft; else `readDate(value)`. Two `undefined` aren't equal here: after a reset they would keep the old text.
  - `update` merges the part typed into what is on screen, worked out from `$.props`: from values captured in the view, autofill would lose two parts.
  - Three blank parts emit `Cleared`, a whole date `Changed`, anything else `Pending`.
  - `focusout` with `within` sends `Left`, as in `checkboxes.ts`.

- [ ] **Step 6: Run and see them pass. Verify and commit.** `git commit -m "feat(ui): type a date in three inputs"`

### Task 3: The time input

**Files:** Create `src/core/time.ts`, `test/core/time.test.ts`, `src/ui/inputs/time.ts`. Modify `src/ui/renderer.ts`, `src/ui/input.ts`, `src/ui/inputs/index.ts`. Test: `test/ui/date.test.ts`, `test/ui/date.browser.test.ts`, `test/ui/renderer.types.ts`

**Interfaces — Consumes:** `pendingTime`, `isPendingTime` and `validation.time.expected` from Task 1.

**Interfaces — Produces:**

```ts
export const parseTime: (text: string) => string | undefined      // "HH:mm"
// Field<V>: `pendingText` also holds a time that isn't one yet, and it gains
readonly pendingTime: [V] extends [string] ? (text: string) => InputMessage : never
// Builtins gains  Record<"time", Renderer<string>>
export const timeInput: Renderer<string>
```

- [ ] **Step 1: Failing test of `parseTime`**

| Text | Time |
|---|---|
| `9`, `09`, `" 9 "`, `9h` | 09:00 |
| `930`, `0930`, `9:30`, `9.30`, `9,30`, `9 30`, `9h30` | 09:30 |
| `1430`, `14.30`, `14:30:00`, `2:30pm`, `2:30 p.m.`, `230PM`, `14:30pm` | 14:30 |
| `2pm`, `2 p. m.` | 14:00 |
| `123` | 01:23 |
| `12pm` | 12:00 |
| `0`, `00`, `12am`, `12.00am`, `12a.m.`, `24`, `24:00`, `2400` | 00:00 |
| `""`, `abc`, `25`, `960`, `24:30`, `9:5`, `1 2`, `:30`, `14am`, `0pm`, `14:30:15`, `9:30x` | `undefined` |

- [ ] **Step 2: Failing tests of the renderer.** Types: `kind: "time"` compiles on a string, not on a number or a closed list. Draws one `type="text"` input without `inputmode`: the number keyboards have no colon and no letters. `2.30pm` stays as typed, after blur too, and submits `14:30`. `25:00` stays through a failed submit with "Enter a time like 14:30", also on a field with a pattern. Initial `14:30:00` is shown and submitted as it is, and so is `25:00`, refused with a pattern. Empty, reset, also on a field empty from the start, `readonly` and saving as for the date. In the browser: Enter submits, an IME Enter doesn't.

| The time understood | Expectation |
|---|---|
| `2`, before leaving the field | nothing |
| then blur | the input still says `2`, the `role="status"` next to it `02:00` |
| then another digit | the status is empty until the next blur |
| `14:30`, `25:00` or an empty field, then blur | nothing |
| initial `14:30:00`, focus and blur | nothing: nobody typed it |
| `2`, blur, reset | nothing |

- [ ] **Step 3: Run and see them fail.** Run: `pnpm exec vitest run test/core/time.test.ts test/ui/date`. Expected: FAIL (no `time.ts`)

- [ ] **Step 4: Implement** as `number.ts` without steps: on screen `pendingText`, else the text typed while `parseTime` of it is a time and equals the value, else the value. The model also holds whether people left the field since they last typed. The input comes with an `h.span` with `role="status"` and `data-omega="time"`, always on the page, since screen readers announce only what changes in an element already there.

- [ ] **Step 5: Run and see them pass. Verify and commit.** `git commit -m "feat(ui): type a time in many formats"`

### Task 4: Keyboard, story, docs

- [ ] **Step 1:** `keyboard.browser.test.ts`: Tab goes through Day, Month, Year and the time, and the form is filled in and submitted without a mouse.
- [ ] **Step 2:** story *Dates and times*, in `inputs.stories.ts` with its MDX page: a booking with a birthday (`autocomplete: "bday"`, hint "For example, 27 3 1985"), an optional date with a minimum, and a time (hint "For example, 14:30 or 2:30pm"). The page covers how to get a string instead of a `Date`, limits, the formats of a time with the one understood next to it, and that a `Date` is midnight UTC: read it with `getUTCDate`. In `form.css`, `[data-omega="date"]` puts the parts in a row, with Year wider. Check it in Storybook at desktop and phone width.
- [ ] **Step 3:** docs.
  - Spec: `PendingDate` and `PendingTime` in *From draft to submit*, the `date` and `time` rows, the new members of `Field<V>`.
  - `TODO.md`: plan 4.4 and the shared checks ticked, phase 4 closed, next step phase 5, and the known limits: the choices under *Left out*, a time lost when its date is edited, dates before the year 1000 typed with their zeros.
- [ ] **Step 4:** `pnpm verify && pnpm lint:anti-slop`, then `git commit -m "docs: dates and times"`
