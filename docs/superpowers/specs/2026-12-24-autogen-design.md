# AutoGen

Phase 7 of the [TODO](../../../TODO.md). It draws a form from its Schema, on top of `Input` and of the [rows and unions](2026-12-24-arrays-unions-design.md) of phase 6.

**(call)** marks a choice Davide hasn't commented on: the author of this document proposes it.

## Why

Developers put together backoffice forms quickly, without writing much. They write the Schema, and by hand only the few fields that need it. The people who fill in the form get the same labels, errors and keyboard use as in one written by hand.

```ts
view: ({ root, submit }) =>
  root(h.form).children(
    ReviewForm.AutoGen(h, {
      omit: ["id", "address.zip"],
      order: ["title", "score"],
      labelMap: { title: "Review title" },
      draw: { score: (path) => ReviewForm.Input(h, path, { kind: "rating" }) }
    }),
    ReviewForm.Errors(h),
    submit(h.button).children("Save"),
    ReviewForm.Status(h)
  )
```

## Goals

- `AutoGen(h)` alone draws a usable form, lists, unions and nested structs included.
- A wrong path in an option doesn't compile.
- One field can be drawn by hand, and the others stay automatic.

## Not goals

- Drawing `root`, `Errors`, `submit` and `Status`: whoever writes the form does, as today **(call)**.
- `sort` and `filterMap`. `order`, `omit` and `labelMap` cover what they did in the only example of today's `AutoGen`, its story. After v1, if someone brings a case.
- Columns or other layouts. Two `AutoGen` in the same form, with `pick` and `omit`, can go in two places.
- Drawing a recursive Schema below its first level.

It has failed if one unusual field forces people to give up `AutoGen` for the whole form.

## Approaches

How to draw one field by hand:

| | Good | Bad |
|---|---|---|
| **`draw`: a function for each path** | One concept, any markup. `Input` already checks its `kind` | Slightly longer when only the `kind` changes |
| `fields`: the options of `Input` for each path | Shorter | No markup of one's own. Overlaps with `labelMap`. The types of `kind` and `options` have to be checked again for each path |
| Both | Handy | Two ways to do the same thing |

Davide chose `draw` on 2026-12-24.

## Options

All of them take the path of a field without row numbers, as translation keys do: `"people.name"` is the name of every person. `"people.0.name"` doesn't compile.

| Option | What it does |
|---|---|
| `pick` | draws only these fields. `"address"` takes all of it, `"address.city"` the section with the city alone |
| `omit` | leaves these out, and wins over `pick` |
| `order` | these come first, in this order, inside their own section. The others follow, in the order of the Schema. In a section it sorts the fields and the nested sections separately **(call)** |
| `labelMap` | labels for this `AutoGen`, titles of sections and lists included |
| `draw` | draws a field, or a whole section, list or union, in place of `AutoGen` |

- `omit` and `pick` take a field off the page, not out of the Schema. An `id` that isn't drawn goes in `initial`: see [Fields left out](#fields-left-out).
- `draw` gets the path to give to `Input`. In a list it is the one of the right row: `(path) => TeamForm.Input(h, path, { kind: "textarea" })` under `"people.notes"`. Its type is the one `Input` accepts for that field.
- `draw` decides the label too: `labelMap` doesn't reach a field drawn by hand **(call)**.
- The radio buttons of a union are a field too, `pet._tag`: `omit` takes them off and `draw` draws them by hand, while the fields of the branch stay.
- `draw` doesn't bring back a field that `omit` or `pick` left out **(call)**.

### Fields left out

The form starts a `Schema.String` at `""`, a boolean at `false` and a list at `[]`. On the page people see that value. Off the page nobody does, and the Schema accepts it: an `id` forgotten in `initial` would be saved as `""`.

So a field that `AutoGen` leaves out needs a value that somebody gave. Without one the submit stops, even if the Schema would accept it. Davide asked for the error on 2026-12-24.

```ts
props: { initial: { id: "42" } }  // saves "42"
props: { initial: {} }            // stops: "Id Enter a value"
props: { initial: { id: "" } }    // saves "": it was written on purpose
```

- It counts as given when it is in `initial`, when the field itself has a default in the Schema, one on the struct around it not being enough, or when the field is drawn elsewhere in the form, by an `Input` or another `AutoGen` **(call)**. An optional field needs nothing.
- People see the error in the summary, without a link, and `isValid` stays `false`. The developer gets a `console.error` that names the path and says to use `initial` or a default **(call)**.
- Known limit: a default that fails counts all the same. When it breaks its own Schema, as `"42"` on a text of at most 1 character, or needs a service, the form already starts from `""`, and that `""` is saved. The Schema is what to fix.
- A struct or a row that goes takes what `initial` gave it along: one added later starts anew.
- In a new row, and in a struct people add, `initial` can't help: the value comes from a default in the Schema, or the field is drawn **(call)**.
- `clear` ignores `initial`, so after it a value that only `initial` gave is missing again **(call)**.
- The rule is about `pick` and `omit` only. A recursive list that `AutoGen` doesn't draw stays `[]` and stops nothing.
- A field drawn with the `field` part of `Form`, or a list drawn with `array`, has to be in `initial` too when it is left out and can stay empty: those parts can't tell the form they are on the page, a known limit of phase 2. `draw` avoids it: `draw: { people: () => … }` instead of `omit: ["people"]`.

## Labels

The [rules of `Input`](2026-12-16-omegaform-effect-ui-design.md#automatic-labels), through the same `fieldLabel`. `labelMap` comes first, as an explicit `label` does. The summary shows the same text as the page, titles of lists included, and keeps the row: with `labelMap: { "people.name": "Full name" }` it says "Full name (row 2)" **(call)**. Today an explicit label drops the row, so the two have to be told apart.

The radio buttons of a union take the label of the union, its `title` included. For a union at the root the path is `_tag`, in `labelMap` and in translations, and without any of them the label is "Type" **(call)**. The same goes for a union that is a row: `stops._tag`.

## What it draws

| In the Schema | On the page |
|---|---|
| A field `Input` knows, such as text or a list of `Literals` | `Input` |
| A struct | a section: `<fieldset>` with its label as `<legend>` |
| A struct that can be missing, such as `NullOr(Struct)` | "Add Address" while it is missing, then the section with "Remove" |
| Any other list | its label, the rows, the error, and "Add another" |
| A union with a `_tag` | the radio buttons of the tag, labelled as the union, then the fields of the current branch |
| A union without a `_tag`, or one that mixes structs and plain values | nothing, with a warning **(call)** |
| A tuple | nothing, with a warning: its rows aren't in the draft at startup **(call)** |
| A field no built-in input can edit: a record, `Schema.Unknown`, a `Date` that isn't encoded as text | nothing, with a warning **(call)** |
| `_tag` of a struct outside a union | nothing: there is no choice to make **(call)** |

The warning is a `console.warn`, once for each path, that says to use `draw`. A field with a `draw` gives none.

A list whose items can't be drawn isn't drawn either. A section left without fields of its own isn't drawn, unless people can remove it: what it holds follows as usual **(call)**.

A struct at the root has no section around it. A union at the root starts with its radio buttons.

### Sections are siblings

Some screen readers read the legend of every `<fieldset>` around a control, so a section never goes inside another. The fields of a section come first, then the structs, lists and unions it holds, after it **(call)**. For example, `address: { street, geo: { lat }, zip }`:

```
┌ Address ──────┐
│ Street        │
│ Zip           │
└───────────────┘
┌ Geo ──────────┐
│ Lat           │
└───────────────┘
```

At the root, and in a row, the order of the Schema stays as it is **(call)**. A row holds everything of its item, so a section there goes inside it: the one exception to the rule.

### Structs that can be missing

```
[Add Address]     →     ┌ Address ─────┐
                        │ Street       │
                        │ City         │
                        │ [Remove]     │
                        └──────────────┘
```

Always open, a section would trap people: one letter in `street` creates the struct, and deleting it doesn't take it away. Davide chose the button on 2026-12-24.

- The section is open from the start when the draft holds the struct, from `initial` or from a default.
- "Add Address" creates it with its starting values, and the focus goes to its first control. "Remove" empties it, back to `null`, `undefined` or a missing key as the core already does, and the focus goes to "Add Address". What people wrote in it is lost.
- "Remove" has the title of the section in its accessible name. While the form saves, both are disabled.
- The structs, lists and unions it holds are drawn after it, so they come and go with it.
- New text for `trans`: `form.add_section`, with `{ label }`. "Remove" shares its text with the one of a row **(call)**.
- A nullable union needs none of this: its radio buttons already have the ×.

### Lists

```
People
┌ Person 1 ─────┐
│ Name          │
│ [Remove]      │
└───────────────┘
[Add another]
```

- The label of the list is text above the rows, and no group of its own.
- A row takes the `title` of its item, and without one the label of the list: `Person 1` with `Schema.Struct({ … }).annotate({ title: "Person" })`, otherwise `People 1` **(call)**. The `title` isn't translated: a form in several languages leaves it out, and gets the translated label of the list.
- The label of the list is part of the accessible name of "Add another", because a page may have more than one: "Add another People" **(call)**. "Remove" already takes the title of its row.
- In a list of plain values, such as links, the input has the title of the row as its label, "Links 1", and the title itself is hidden, or people would read it twice **(call)**.
- Keys of rows, focus, "Row 2 removed, 2 left" and the messages about too few rows are the ones of phase 6.
- New texts for `trans` **(call)**: `form.add_row` ("Add another"), `form.remove_part` ("Remove"), `form.row_title`, with `{ label, row }` ("Person 1").

### Recursion

A struct isn't drawn inside itself. With `Person = { name, parent: NullOr(Person) }` the form shows `name` alone. Davide decided it on 2026-12-24. The same holds for a list, `replies: Array(Comment)` in `Comment`, and for two structs that hold each other. A union is left out whole when one of its branches closes the circle **(call)**: `left` isn't drawn in `Expr = Num | Add { left: Expr }`. When the field that isn't drawn is required, the form can't be submitted without `draw`, so there is a warning. The same struct in two places side by side, such as `billing` and `shipping`, is drawn twice. To draw the field that closes the circle, use `draw`.

Whether a struct is the same is told by `StructNode.objects`, which every level of a recursive Schema shares.

## Names

New values of `data-omega-form`, each with its key in `classes`: `section`, `section-title`, `section-add`, `section-remove`, and `list-title` for the label above the rows **(call)**. Rows keep theirs. `omega-form.css` gives a section the spacing of the form and a title that stands out from the labels, with the tokens it already has.

## Constraints

- `AutoGen(h, options?)` sits inside the `view` of `Form`, like `Errors(h)`, and needs none of its parts. `Form` shares with it what the rows need, and takes their messages from it.
- The functions in `draw` use the `h` of the page, so their events reach the page.
- An edit still draws only the field it touches, and 100 generated fields stay within the 2 ms of decision 7 (`pnpm bench`).
- The types of the options have to hold on 1000 fields: `test/ui/thousand.types.ts` gets a case.
- No mutations, few comments.

## Checks

- The tests of `OmegaAutoGen`, translated, except `sort`. The one with the slot becomes `draw`.
- Every line of the table above, and each option on a nested field and in a list.
- `draw` in a list: after a row goes, the field drawn by hand still writes in its own row.
- A field left out, for each way of giving it a value and for none, in a row too.
- A struct that can be missing: added, removed, open from `initial`, and submitted while missing.
- Recursion through a struct, a list, a union, and two structs that hold each other.
- In the browser, with the keyboard only: add and remove, for rows and for a struct, and the link of the summary to "Add another".
- Types: a path that doesn't exist, one with a row number, and a `kind` that doesn't fit the field in `draw` don't compile.
- The page in light and dark, at 320px.

## Documentation

A section *AutoGen* in Storybook, with a live example for each option and one of a backoffice form with a list and a union. *Parts* and *Classes* list the new names. The main design takes the new signature, without `sort` and `filterMap`.

## Left to the builder

How `Form` shares what rows need, the file layout, and the exact CSS.
