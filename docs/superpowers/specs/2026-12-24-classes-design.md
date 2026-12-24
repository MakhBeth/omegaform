# Classes set once

Phase 5.bis of the [TODO](../../../TODO.md). It builds on the hooks of [`omega-form.css`](2026-12-23-omega-css-design.md#hooks).

**(call)** marks a choice Davide hasn't commented on: the author of this document proposes it.

## Why

An app that styles with classes, as with Tailwind, sets them once and gets the same look on every form. We don't recommend atomic CSS, but people who fill in a form deserve a consistent look whatever the app is built with.

```ts
// form.ts, once per app
export const form = OmegaForm.init({
  classes: {
    field: "mb-4",
    label: "text-sm font-medium",
    input: "rounded-md border px-3 py-2 aria-invalid:border-red-600",
    popup: "rounded-md border bg-white shadow-lg"
  }
})
```

```ts
// signup.ts
import { form } from "./form.ts"

const SignupForm = form.make("SignupForm", Signup)
```

## Goals

- Every element that a class-based app needs to style takes a class from `init`, popups, chips and the checkbox included.
- A wrong key doesn't compile.
- Without `classes`, no form gets a `class` attribute it didn't have.
- The documentation is the main deliverable: without it nobody finds the pattern.

## Not goals

- A shared key, or any other way to change the classes while the app runs: the cascade does it, see [Documentation](#documentation). After v1, if someone brings a case it doesn't cover.
- Exporting the built-in renderers.
- Merging classes that conflict, as `tailwind-merge` does.
- Tailwind as a dependency.
- Classes that depend on a state. States are in the DOM: `aria-invalid:`, `disabled:`, `data-highlighted:`.

It has failed if an app has to write a renderer again only to add a class.

## Approaches

| | Good | Bad |
|---|---|---|
| **`classes` in `init`** | One file. Reaches the inner parts. The form is set up as soon as it is imported | Touches almost every renderer |
| Exporting the built-in renderers, to wrap one by one | Little code here | Long for the app, one line for each kind, and reaches only the main element |
| A shared key, with a provider above the forms | The classes can change while the app runs, and the same form can look different in two places | Forgetting the provider gives no error. The cascade already covers both cases |

**`classes` in `init`**, chosen by Davide on 2026-12-24. The TODO was against it because the names of the inner parts would become a public API to keep stable. The feature is always in beta, so they can change.

## Keys

A key is a value of `data-omega-form`. All of them are optional strings.

- **Existing:** `field`, `label`, `hint`, `error`, `tip`, `input`, `number`, `step`, `range`, `checkbox`, `choices`, `date`, `time`, `clear`, `chips`, `chip`, `positioner`, `popup`, `submit`, `summary`, `errors`, `errors-title`, `errors-message`, `errors-list`, `errors-link`, `status`.
- **New (call):** elements that have no name today get one, as a `data-omega-form` value too. `omega-form.css` doesn't change.

| New value | Element |
|---|---|
| `choice` | the `<label>` around each radio button or checkbox of a group |
| `check` | the radio button or the checkbox itself, single or in a group |
| `slider`, `range-value` | the `<input type="range">` inside `range`, and the value beside it |
| `date-part`, `date-label` | the box of day, month and year, and its label |
| `option`, `option-check` | an option of a popup, and its ✓ |
| `clearable` | the box around a control and its × |
| `arrow` | the ▾ of `multiple` |
| `empty` | "no match", in an autocomplete |
| `chip-remove` | the × of a chip |

- **Two keys without a hook of their own (call):** `number-input` and `chips-input`. There the border belongs to the box around the input, so the classes of `input` would draw a second one inside it. These inputs keep `data-omega-form="input"` and don't take the classes of `input`.

```ts
classes: {
  input: "rounded-md border px-3 py-2",
  number: "flex rounded-md border",
  "number-input": "px-3 py-2"
}
```

## Which class wins

- A class given to one element **replaces** the shared one of that element. With both, the order in the CSS would decide between two utilities in conflict, not who writes the form.

```ts
SignupForm.Input(h, "email")                                    // class="rounded-md border px-3 py-2"
SignupForm.Input(h, "email", { attrs: { class: "rounded-full" } }) // class="rounded-full"
```

- `attrs` reaches the main element, as today: the group for `date`, `choices` in a list of choices, the button or the input for a list that opens. The other parts keep their shared classes.
- The same for submit: `submit(h.button.attr("class", "w-full"))` replaces `submit` **(call)**. To check first: whether a part can see the class of the element it is given.
- A custom wrapper, summary or renderer writes its own classes: `classes` reaches only what OmegaForm draws. A renderer can read them from its field, as `f.classes.input` (Davide, 2026-12-24). The checkbox goes through `wrapper` too, with `labelBeside: true`: the wrapper puts the label after the control. One that ignores it draws the label above, still tied to the checkbox.
- With `omega-form.css` too, the order of the layers decides, as in *Frameworks*.

## Documentation

A page, *Classes*, in *Styling* after *Frameworks*, with a live story. In English. It opens with:

> **Always in beta.** OmegaForm is strictly biased about the experience it gives to the people who fill in a form. It is also biased about how to build that experience.
>
> We have always believed that atomic classes are a bad idea: see Zeldman's [Kiss My Classname](https://zeldman.com/2017/01/03/kiss-my-classname/). They tie the look of a form to its structure and logic. When those layers mix, it is hard, if not impossible, to improve one without breaking the other. That is why this feature will always be in beta.
>
> But there is no silver bullet in DX, and legacy solutions will be around for a long time. With modern CSS and AI we don't consider atomic CSS a best practice. But we care more that the people who use your app get a look as consistent as possible. So here is how to set up OmegaForm with a class-based system.

Every point after it has an example (Davide, 2026-12-24):

1. **Set the classes once**: a complete `form.ts` to copy, and two different forms that import it.
2. **The keys**: the full table, and what each one reaches.
3. **One field that differs**: `attrs` replaces the shared class.
4. **States**: `aria-invalid:`, `disabled:`, `data-highlighted:`.
5. **When the look changes while the app runs**: the classes stay, an attribute above them changes.

   ```css
   @custom-variant compact (&:where([data-density="compact"], [data-density="compact"] *));
   ```

   ```ts
   // form.ts
   classes: { input: "px-3 py-2 compact:py-1" }

   // anywhere, also while the app runs
   h.section.attr("data-density", "compact").children(SignupPage(h, {}))
   ```

   And the same in plain CSS:

   ```css
   .input { padding-block: 0.5rem; }
   [data-density="compact"] .input { padding-block: 0.25rem; }
   ```

The story uses classes written by hand in a CSS file of its own, since Tailwind isn't a dependency **(call)**. *Parts* lists the new values, and *Basics* and *Frameworks* link to the page.

## Checks

- Each key lands on its element, in every kind that draws it.
- `attrs: { class }` replaces the shared class, and the other parts keep theirs.
- Without `classes`, the DOM has no new `class`.
- A key that doesn't exist doesn't compile.
- Two `init` with different classes on the same page stay separate.
- An edit still draws only the field it touches.
- By hand: the Tailwind examples in a throwaway project outside the repository.

## Left to the builder

How the classes reach the components inside a renderer, and the look of the story.
