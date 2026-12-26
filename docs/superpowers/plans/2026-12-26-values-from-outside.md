# Values from outside Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a form that is clean after `save` succeeds, and `write(path, value)` for a component drawn in the form.

**Architecture:** while it saves, the form's Model keeps the state it submitted, `sent`, in place of the `outdated` flag: `undefined` means that people reset or cleared the form meanwhile. On success the core takes the start from `sent`. `write` builds the existing `ChangedField` message, with a typed path and value.

**Tech Stack:** TypeScript 7.0.2, `effect` 4.2.1, `vitest` 5.1.2, Storybook 11.

**Spec:** [2026-12-26-values-from-outside-design.md](../specs/2026-12-26-values-from-outside-design.md)

## Global Constraints

- Only runtime dependency: `effect` 4.2.1. `write` is the only addition to the public API.
- Functional style, no mutations. Few comments: only the non-obvious why, one line.
- Docs in English, with an example for every point.
- Branch `feat/values-from-outside`. Every task ends with `pnpm verify` green and a commit without attribution lines.

## Review Focus

1. **`write` while the form saves:** the value stays, and the form is dirty after the save. Task 2.
2. **A row removed, then saved, then `reset`:** the removed row doesn't come back, and rows get new keys. Task 1.
3. **A second save that is refused after one that succeeded:** the start stays on the first save. Task 1.
4. **`write` on a field with an error on show:** the error is checked again, and no other error appears. Task 2.
5. **`write` to a row that is gone, by `row.path`:** nothing changes. Task 2.

---

### Task 1: A clean form after saving

**Files:** Modify `src/core/{state,session,index}.ts`, `src/ui/form.ts`. Test `test/core/state.test.ts`, `test/ui/form.test.ts`.

**Produces:**

```ts
// src/core/state.ts: `sent` is the state as it was submitted
export const saved: (state: FormState, sent: FormState) => FormState
```

- [ ] Core tests: after `saved(state, state)` `isDirty` is false and the draft and row keys are the same objects; `reset` goes back to the saved draft; an edit made after `sent` keeps `isDirty` true and `reset` drops it; a removed row stays out after `reset`; a blank of `initial` is still one after a save and a `reset`
- [ ] Form tests on `SavedPage`, which shows `isDirty`: clean after a success, dirty after a refusal, `reset` after a save, `reset` and `clear` while saving leave the start as it was, a refusal after a success
- [ ] Run them: they fail
- [ ] Implement. `startBlanks` comes from `sent.blanks`, back from keys to indexes
- [ ] `pnpm verify`, commit `feat: a form is clean after saving`

### Task 2: `write`

**Files:** Modify `src/ui/form.ts`, `src/init.ts`. Create `test/ui/write.test.ts`, `test/ui/write.types.ts`. Modify `test/ui/thousand.types.ts`.

**Produces:**

```ts
// returned by `make`; `Initial`, so a struct can be written without all its fields, as in `initial`
write: <const P extends Path<E>>(path: P, value: Initial<At<E, P>>) => typeof FormMessage.ChangedField.Type
```

- [ ] Type tests: a wrong path, a wrong value, `null` only where the schema takes it, a row by index and by `row.path`, a union with only its `_tag`, a field of `Thousand`, and a page whose sender is outside the form can't mount
- [ ] Tests: a button next to the `<form>`; the postcode with a slow lookup, on first render, on edit, on `reset`, and on `reset` with a lookup running; the five lines of Review Focus that belong here; a server's error on that field goes away
- [ ] Run them: they fail
- [ ] Implement, then `pnpm verify`, commit `feat: write a field from a component in the form`

### Task 3: Documentation

**Files:** Create `stories/form/{saved,write-from-outside}.{ts,mdx}`. Modify `stories/form/form.stories.ts`, `stories/form/clear.{mdx,ts}`, the main design, `TODO.md`.

- [ ] *Saved*: an "Unsaved changes" text that goes away after saving
- [ ] *Write from outside*: a button, and the postcode with a slow lookup that says "City set to Roma" in a `role="status"`
- [ ] `pnpm verify`, `pnpm build-storybook`, look at both pages in the browser, commit `docs: saved forms and values from outside`
