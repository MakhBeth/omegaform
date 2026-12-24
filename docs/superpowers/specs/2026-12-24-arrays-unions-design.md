# Arrays and unions

Phase 6 of the [TODO](../../../TODO.md). It completes `array(path)` and `tag(path)` of the [main design](2026-12-16-omegaform-effect-ui-design.md#api).

**(call)** marks a choice Davide hasn't commented on: the author of this document proposes it.

## Why

People add and remove rows, and choose between branches, without losing what they typed or where they are. Whoever writes the form keeps their own markup, and the compiler tells them what they forgot.

## Not goals

- Drawing rows and branches from the Schema: `AutoGen`, phase 7, on top of these parts.
- Sorting rows by hand.
- Disabling "Add" or "Remove" at the limits: the buttons stay enabled, and the error says what to fix.

It has failed if taking out a row moves text, focus or errors onto its neighbour.

## Approaches

| | Good | Bad |
|---|---|---|
| **Array: parts in the `view`** | Free markup, like `root` and `submit` | A few more lines |
| Array: a component with `title`, `add` and `row` | Short | We decide the markup |
| **Union: `tag(path)`, read with Effect's `Match`** | Nothing new to learn. A forgotten branch, or `null`, doesn't compile | One line for `null` |
| Union: `tag(path, { Cat, Dog })` | Shorter | A second `Match`, ours |

Davide chose the parts, and asked for `Match`, on 2026-12-24.

## Arrays

```ts
view: ({ root, array, submit }) => {
  const people = array("people")
  return root(h.form).children(
    people.rows.map((row) =>
      row.root(h.fieldset).children(
        row.title(h.legend).children(`Person ${row.index + 1}`),
        TeamForm.Input(h, `${row.path}.name`),
        row.remove(h.button).children("Remove")
      )
    ),
    people.error(h.p),
    people.add(h.button).children("Add another person"),
    TeamForm.Errors(h),
    submit(h.button).children("Save"),
    TeamForm.Status(h)
  )
}
```

| Part | What it does |
|---|---|
| `rows` | one entry per row: `key`, `index`, `path`, `root`, `title`, `remove` |
| `row.root` | gives the element the key of the row and makes it a group named by its title, which can take the focus |
| `row.title` | the name of the group |
| `row.remove` | the button that takes the row out. Its name includes the title: "Remove Person 2" |
| `error` | the error on the list itself, such as too few rows. Without one it draws nothing **(call)** |
| `add` | the button that adds a row at the end, described by `error` |

`array` takes only paths that hold a list. An array in a row works the same way: ``array(`${row.path}.phones`)``.

While the form saves, `add` and `remove` are disabled like the fields.

### A row keeps its identity

`Input` uses its path as key. When row 0 goes, `people.1.name` becomes `people.0.name`, and the input is drawn from scratch even if its row has a key. So `row.path` holds the key of the row instead of its index **(call)**:

```ts
row.path  // "people.#3" at runtime, `people.${number}` for the compiler
row.index // 1
```

The form turns it into the index when it reads or writes. The `name` attribute, labels, errors and `values` keep the index. Paths written by hand, such as `"people.0.name"`, work as before. To read the value of a row, use the index: `values.people?.[row.index]`. A message from a row that is gone does nothing.

### Errors when rows change

- The errors on show follow their row. The ones of a removed row go.
- A new row shows no errors until the next submit, even while other rows have some.
- The errors of the server on the list go, as the core already does.

For example, with "Enter a value" on Person 2, removing Person 1 leaves it on the same field, now Person 1.

### Focus and screen readers

| Action | Focus | Announced |
|---|---|---|
| Add | first control of the new row | nothing more: the focus reads group, label and control |
| Remove, with rows after it | the row that takes its place | "Row 2 removed, 2 left" |
| Remove the last of several | the row before | "Row 3 removed, 2 left" |
| Remove the only row | `add` | "Row 1 removed, 0 left" |

`Status(h)` announces it, so a form with rows draws it even without `save`. The text is `form.row_removed`, with `{ row, left }`.

### Too few or too many rows

| Rows | Rule | Message |
|---|---|---|
| 0 | at least 2 | "Add at least 2" **(call)** |
| 1 | at least 2 | "Add 1 more. You need at least 2" |
| 6 | at most 5 | "Remove 1. You can have up to 5" |

New keys: `validation.rows.minLength`, with `{ minLength, missing }`, and `validation.rows.maxLength`, with `{ maxLength, extra }`. A list drawn whole by one `Input`, such as checkboxes, keeps `validation.array.*` and "Choose at least 2", whatever it holds. The link in the summary goes to `add`.

### Rows in the summary

An entry says which row it is about: "Name (row 2) Enter a value", and "Number (row 2.1)" for the first phone of the second person. The label above the field stays "Name". The text is `form.row_label`, with `{ label, row }`. A `label` given to the `Input` stays as written. Davide chose it on 2026-12-24.

## Unions

```ts
PetForm.Input(h, "pet._tag"),
Match.value(tag("pet")).pipe(
  Match.tag("Cat", () => PetForm.Input(h, "pet.lives")),
  Match.tag("Dog", () => PetForm.Input(h, "pet.breed")),
  Match.when(null, () => null),
  Match.exhaustive
)
```

- `tag("pet")` returns `{ _tag: "Cat" }`, `{ _tag: "Dog" }` or `null`. It is `null` while nobody has chosen, and when the union itself is `null`.
- For a union at the root: `tag()`, with `Input(h, "_tag")`.
- `values.pet` can't go into `Match.tag`: in a draft `_tag` may be missing, and it doesn't compile.
- The examples use `Match.exhaustive`. `Match.tagsExhaustive` compiles without the `null` case, and then throws on a form nobody has filled in.
- The × of the radio buttons takes a nullable union back to `null`. It already works, and gets a test.
- A union told apart by another field, such as `first: "alpha" | "beta"`, has no `tag`: `values` is enough, as in `IntersectionError`.

### Changing branch

A value that the new branch can hold stays. Any other restarts from the initial value the Schema gives that field.

```ts
// Person → Company
{ _tag: "Person", email: "ada@x.it", contact: "Ada" }
{ _tag: "Company", email: "ada@x.it", contact: { name: "", phone: "" } }
```

- The value itself is compared with the new type, not the two branches. From Person to a third branch without `contact`, and then to Company, `contact` restarts all the same.
- An option missing from the new list restarts too **(call)**.
- Text of the right type that breaks a rule, such as one too short, stays: the submit reports it.
- An unfinished date or time stays when the field was text before too, such as a time, and restarts when a date becomes text. The same text field drawn as a time in one branch and as plain text in the other isn't supported.
- A field that is text in one branch and a struct in another, like `contact`, is drawn as `pet.contact` in the first and `pet.contact.name` in the second. In a union with a `_tag`, an `Input` compiles when its path can be drawn in at least one branch, and at runtime it follows the current one, as `OmegaTaggedUnion` does with `unionMeta`.
- Fields only the old branch has stay in the draft, and decoding drops them.

## Names

New values of `data-omega-form`, each with its key in `classes`: `row`, `row-title`, `row-remove`, `row-add`. The error of the list uses `error`. Unions add none. `omega-form.css` styles the four with its tokens.

```ts
OmegaForm.init({
  classes: { row: "rounded-md border p-4", "row-remove": "text-sm underline" }
})
```

## Checks

- Core: errors that follow their rows, no errors on a new row, a field that changes type, also through a third branch.
- A renderer with local state keeps it when an earlier row goes, nested rows included.
- In the browser, with the keyboard only: every line of the focus table, and the link of the summary.
- Types: `array` refuses a path that isn't a list, `tag` one that isn't a union. A forgotten branch and a forgotten `null` don't compile.
- An edit still draws only the field it touches.
- Translated tests: `TaggedUnionBehavior`, `IntersectionError`, `TaggedUnionLegacyWarning`.

## Documentation

Two sections in Storybook, *Arrays* and *Unions*, with a live example for every point. *Parts* and *Classes* list the new names. The table of parts in the main design changes too.

## Left to the builder

How the summary finds the id of `add`, and the look of the rows.
