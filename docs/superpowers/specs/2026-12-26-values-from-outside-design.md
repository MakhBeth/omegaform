# Values from outside: design

Design from 2026-12-26 for phase 7.bis of the [roadmap](../../../TODO.md). It closes two gaps with today's OmegaForm before the release: a form that is clean after saving, and a field written from outside.

## A clean form after saving

People change "Ada" to "Grace" and save. Today `isDirty` stays `true` and the page still says "Unsaved changes". Phase 9 would warn them before leaving.

When `save` succeeds, the draft **as it was submitted** becomes the new start:

- `isDirty` is `false`, and `reset` goes back to "Grace", as in Vue with `prevent-and-reset`
- what is on the page doesn't change: same values, same row keys, same focus
- `submitted` stays `true`

There is no option to turn it off.

| Case | What happens |
|---|---|
| `save` ends with `Rejected` | The start doesn't change, and the form stays dirty |
| "Roma" is written while the form saves | It stays in the draft and `isDirty` stays `true`: it wasn't saved |
| `reset` or `clear` is pressed while the form saves | The start doesn't change: people left that draft, as already happens with a refusal |
| No `save` in `make` | Nothing changes: the form doesn't know whether the page saved |
| The server changes the values, such as "grace" into "Grace" | The form keeps what people wrote. To load the server's values, change the `key` of `Form` |

## A field written from outside

`make` also returns `write(path, value)`, for a component drawn in the `view` of `Form`:

```ts
Clicked: ($) => $.send(AddressForm.Form, AddressForm.write("city", "Milano"))
```

- The compiler checks the path and the value against the encoded schema: `write("city", 3)` doesn't compile. A sender with no form above it doesn't compile when the page is mounted.
- It is an edit like one people make. It corrects the errors on show, hides the server's error on that field, sets `isDirty`, and never shows new errors.
- `null` and `undefined` empty the field where the schema takes them. A struct or a list written whole gets its missing fields.
- It doesn't move the focus.
- It never adds a row: `write("people.1.city", "Roma")` does nothing when there is one person. The positions the schema requires, such as those of a tuple or the first of a `NonEmptyArray`, can be written.
- The component can sit next to `root(h.form)`, so its button or dialog can be outside the `<form>` element.

### Three cases

1. **An action**, such as a "Use my address" button or a dialog: `$.send` as above.
2. **A dialog that edits one field** is that field's renderer, with `f.change(value)`. It works today.
3. **A reaction to an ordinary `Input`**, such as the postcode that fills in the city. A component takes `postcode: values.postcode` and `dirty: isDirty` as props, reacts in `onPropsChange`, and runs a lookup `Command` with `mode: "switch"`.

Case 3 has three traps, which the story shows how to avoid:

- `reset` changes the postcode too, and the lookup would replace the starting city. When the form is clean after the change, look up nothing.
- A slow lookup can end after a `reset`. When the form becomes clean, run `Command.interrupt(FindCity)`.
- A save faster than the lookup makes the form clean too, and there the lookup has to go on. When `saving` has just ended, do nothing.

Whether the lookup replaces a city people wrote by hand is up to the app. Nothing runs when the form appears, so a city corrected earlier stays.

### Known limits

- The page's own `update` can't write. The component that writes has to be inside `Form`'s `view`.
- A late write to `people.0.city` reaches whoever is first by then. `row.path` follows its row, and does nothing once the row is gone. After `write` replaces the whole list, keys go by position, so a late write can reach another person.
- Screen readers don't hear that a field changed by itself. The component says it in a `role="status"`, as the story does: "City set to Roma".

## Approaches

Davide chose the first on 2026-12-26, after a review with Codex. Cases 1 and 3 were tried on the real form with a throwaway test.

| Approach | Why, or why not |
|---|---|
| **`$.send` from a component in the form** | One new function, and it covers the three cases |
| A service the form listens to | The page's `update` can write, but every page provides a layer, "Roma" reaches every form of that `make` on the page, and it is lost when no form is mounted. For after v1, if a case needs it |
| The form state in a `UiAtom` | Closest to Vue, but every form needs an id, every app an `AtomRegistry`, and submit, reset and rows would be rewritten. To look at again in phase 9 |
| Rules in `make`, `onChange: { postcode: … }` | Case 3 covers them |
| A `Changed` event | It breaks every existing `onEmit` written as an object |

## What to deliver

- Core: the new start after a save, with tests for each case in the table, rows included
- UI: `write`, with type tests for wrong paths and values, row paths and unions, and the 1000-field schema still compiling
- Tests on the form for the three cases, a write while saving, and the three traps
- Two pages in the Storybook: *Saved* (edit, save, clean) and *Write from outside* (a button, and the postcode with a slow lookup)
- Updates to the main design, to [*Clear*](../../../stories/form/clear.mdx), where `reset` goes back to `initial`, and to the roadmap

Out of scope: persistence and the warning before leaving (phase 9), adding rows already filled in, and reading the form from outside its `view`.
