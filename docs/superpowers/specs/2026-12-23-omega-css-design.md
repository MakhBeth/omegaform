# `omega-form.css`: the default stylesheet

Phase 5 of the [TODO](../../../TODO.md). It details [Wrapper and CSS](2026-12-16-omegaform-effect-ui-design.md#wrapper-and-css) and replaces its `omega-*` classes with `data-omega-form` attributes.

**(call)** marks a choice Davide hasn't commented on: the author of this document proposes it.

The stylesheet is optional. We recommend importing it.

## Goals

- One optional file, `src/ui/omega-form.css`, that covers every built-in input, the wrapper, the summary, the status and the submit button.
- A neutral look, in light and dark, that adapts to the app around it.
- An app changes the look through tokens, and any rule of its own wins without fighting over specificity.
- Every state in the [UX principles](../../../README.md#ux-principles) is visible: default, hover, focus, filled, error.
- A documentation page on layers, including Tailwind 4.

## Not goals

- A CSS reset, a page layout, or styles for anything outside the form's parts.
- Themes or variants beyond the tokens and `--omega-step`.
- Styling the inside of custom renderers.
- Springs, bounces, 3D buttons, shaking the form on an error.
- A dark mode switch: the app decides its `color-scheme`.

It has failed if an app needs `!important` to change something, if importing the file changes anything outside the form, or if a form without the file stops working.

## Approaches

How the stylesheet finds its elements:

| | Good | Bad |
|---|---|---|
| Classes, `omega-field` | Familiar | `attrs: { class }` on a control replaces ours, and so could a class on `root(h.form)` |
| **`data-omega-form` attributes** | Already on the choices, date, time, popups and the step and clear buttons; an app's classes can't remove them | Less usual to write |
| Bare elements, `form > div > label` | No change to the DOM | Styles the app's own elements inside the form, and breaks when the DOM changes. It is what the stories do today |

**`data-omega-form`**, chosen by Davide on 2026-12-23 as `data-omega`, and renamed on 2026-12-24 with the file: `omega-form` is what belongs to the form, `--omega-*` what a future `omega-components` can share.

Every selector goes inside `:where()`, states included: `:where([data-omega-form="input"]:hover)`. Its specificity is zero, so any selector of an app wins, also one written in our own layer. Between our rules only the order counts: states come after the base, and error after hover. A pseudo-element can't go inside `:where()` and stays outside: `:where([data-omega-form="submit"][data-loading])::after`.

## Hooks

New values, next to the existing `choices`, `date`, `time`, `step`, `clear`, `positioner` and `popup`:

| Value | Element |
|---|---|
| `submit` | the `submit` part |
| `field`, `label`, `hint`, `error`, `tip` | the default wrapper |
| `input` | the text inputs, `color` included, textarea, select, and the triggers and inputs of `multiple` and the autocompletes |
| `number`, `range` | the `div` that joins the input with its buttons or its value |
| `checkbox` | the row of a single checkbox and its label, in the default wrapper |
| `chips`, `chip` | the chips of `autocompletemultiple`, with its input, and each of them. The attributes of the kit are on every Combobox of the app too, so we never style by those alone |
| `summary` | the container of the errors, which OmegaForm always draws: it carries only the focus ring, with the corners of the default summary |
| `errors` | the content of the default summary: see [The error summary](#the-error-summary) |
| `errors-title`, `errors-message`, `errors-list`, `errors-link` | its title, a general message, the list of fields, a link to a field |
| `status` | the saving status |

- Only the built-in renderers mark their controls. A custom renderer stays unstyled unless it writes `data-omega-form="input"` itself, which is public and documented.
- A custom wrapper or summary writes the same values on its own elements to get the same style, or leaves them out. OmegaForm draws `summary` in any case, so it carries no look that someone would have to undo.
- Only what a rule needs gets a mark: the `root` part and the `div` around a control have none (Davide, 2026-12-23).
- States come from what is already in the DOM: `aria-invalid`, `:disabled`, `aria-disabled`, `data-loading`, `:checked`, `data-highlighted`. No new state attributes.
- Buttons other than submit, such as the app's own "Clear", are left alone.

## The layer

Everything, tokens included, is inside `@layer omega-form`, with no `!important`. CSS outside a layer always wins over it.

The other side: an app's reset outside a layer wins too. The [documentation](#documentation) says to put the reset in an earlier layer.

A browser without layers skips the whole file and shows the unstyled form, which works.

## Tokens

Defined on `:root`, and overridden there or on any container. Names in the style of Open Props, values our own. Starting values, to be tuned while looking at the stories:

| Token | Value |
|---|---|
| `--omega-font-size` (controls) | `max(16px, 1em)` |
| `--omega-font-size-small` (hint, tip) | `0.875em` |
| `--omega-size-control` | `max(44px, 2.75rem)`: it grows with the text, and stays 44px where the root text is smaller |
| `--omega-width-field` | `24rem` |
| `--omega-width-number` | `12rem` |
| `--omega-width-color` | `4rem` |
| `--omega-space-1` … `-4` | `0.25rem`, `0.5rem`, `0.75rem`, `1rem` |
| `--omega-padding-inline` | `12px` |
| `--omega-radius` | `6px` |
| `--omega-border-width` | `1px` |
| `--omega-text` | text of controls and popups, paired with the surface. Labels, hints and legends inherit the app's |
| `--omega-text-muted` | tips, disabled text |
| `--omega-surface`, `--omega-surface-hover` | background of controls and popups |
| `--omega-border`, `--omega-border-hover` | |
| `--omega-accent`, `--omega-on-accent` | submit, checked, highlighted option |
| `--omega-danger` | |
| `--omega-focus` | not defined: falls back to the accent |
| `--omega-step-surface` | not defined: transparent. The step buttons of a number (Davide, 2026-12-24) |
| `--omega-errors-*` | see [The error summary](#the-error-summary) |
| `--omega-shadow-popup` | |
| `--omega-ease`, `--omega-ease-enter` | our own curves, stronger than the CSS keywords |
| `--omega-time-fast`, `--omega-time-enter`, `--omega-time-slow` | `125ms`, `200ms`, `300ms` |
| `--omega-speed` | `1`, and `0` with reduced motion: multiplies every time above, and the `1s` of the spinner |

`--omega-step` keeps its four values and isn't defined on `:root` either.

- **A token never reads another token.** On `:root` it would be resolved there, and overriding the first one on a container would not change the second. A rule does it instead: `var(--omega-focus, var(--omega-accent))`.
- `rem` for what grows with the text: sizes, widths, vertical space. `px` for borders and horizontal padding, which would otherwise take room from enlarged text.
- `max(16px, 1em)` is the size inherited from the parent, but at least 16px, because iOS zooms the page when a smaller field takes the focus. It goes on the `input` hook, after `font: inherit`. Buttons only inherit.

## Colours

- From the Open Color palette, copied as values, in pairs with `light-dark()`: its grays and its red for the errors. The accent is black, white in dark: an app that has a color of its own sets it.
- They follow the `color-scheme` of the app, not the system: a light-only app never gets a dark form. An app that supports both writes `color-scheme: light dark`.
- A control sets both its text and its surface, so it stays readable in a dark app that doesn't declare `color-scheme`. There it is a light control on a dark page, and the documentation says to declare it.
- A browser without `light-dark()` (before mid-2024) loses our colours. The form still works.
- By default Vite's build rewrites `light-dark()` for older browsers, with two variables that it sets only where it finds a `color-scheme`. Without one our colours disappear. We don't set those variables: they belong to the whole page, and ours could win over the app's and break its dark theme. The documentation asks for `build.cssTarget` instead, in a page of its own (Davide, 2026-12-24).
- Contrast in both schemes: at least 4.5:1 for text, 3:1 for borders of controls and the focus ring.
- One shadow, on the popups. In dark, a lighter surface and the border separate them from the page.

## Layout

- Fields are stacked by a bottom margin on `field`, not by `gap` or a `display` on the form: that would change the app's own elements inside it, miss the fields nested in a `<section>` of the app, and leave space around the empty summary and status. Those two get their margin only when they aren't `:empty`.
- `min-height`, never `height`. Every control, every label of a choice and every option of our popups is at least 44px tall on any device. The options of a native `select` belong to the browser. The exception is `--omega-step: stacked`, with buttons of 24px each.
- **Everything we draw has `max-width: 100%`**, with `box-sizing: border-box`: controls, groups, labels, messages, summary. A `fieldset` also needs `min-width: 0`, or its content keeps it wide. Only the popups differ: they are placed over the page, so their limit is the room the kit measures, `var(--available-width)`, for the minimum width too.
- A control without a width of its own is `--omega-width-field` wide.
- **Width by content (call):** a one-line text input whose schema has a maximum length under 20 gets the HTML attribute `size` with that length, and CSS gives it `width: auto`. A longer maximum changes nothing: 20 is the width browsers already use, and a bigger `size` would leave the page without the stylesheet. It works without the stylesheet too. `attrs: { size }` overrides it. `size` limits nothing that people type.
- A textarea is at least twice `--omega-size-control` tall and grows with its text, through `field-sizing` (Davide, 2026-12-24). A browser without it keeps a fixed height.
- Numbers, dates, times and colours have their own width.
- Logical properties throughout, so right-to-left works.
- The popups and `--omega-step` rules move here from `stories/form/form.css`.

## States

| State | Look |
|---|---|
| Hover | darker border, only on what can be used and only with `@media (hover: hover)`, so that it doesn't stick after a tap **(call)** |
| Focus | an outline of 2px, against the border of text fields and numbers, 2px away from the rest, through `:focus-visible`. The summary uses `:focus`: after a click on the submit button, `:focus-visible` doesn't match there. The groups of radio buttons and checkboxes show the ring only when the keyboard brings the focus there, since a press on an option focuses the group too. On the joined number control it goes around the whole of it |
| Filled | the value at full contrast; checked radio buttons and checkboxes in the accent **(call)** |
| Error | border in the danger colour, and the message in words. With the focus, both the border and the ring show |
| Disabled | muted text and surface |
| Saving | the submit button keeps its look and shows the spinner |
| Highlighted option | accent surface, and a transparent outline that Windows high contrast makes visible **(call)** |

Radio buttons, checkboxes and the range stay native, coloured with `accent-color`. Drawing them ourselves would mean every state again, in light, dark and high contrast. A native control takes no border colour, so:

- hover colours the background of the whole row, which is the label people click;
- an error draws a line in the danger colour at the start of the group, or of the single checkbox or range, inside it. These always keep `--omega-space-2` free at their sides, which the background on hover needs too, so the error moves nothing and no edge cuts the line.

## The error summary

What `Errors` draws can be restyled whole, one side of the border at a time, with tokens. None is defined on `:root`: each falls back to a general one, in the rule, so changing `--omega-danger` alone is enough to change everything.

| Token | Falls back to |
|---|---|
| `--omega-errors-surface` | a light tint of the danger colour |
| `--omega-errors-text` | `--omega-text` |
| `--omega-errors-title` | `--omega-danger` |
| `--omega-errors-link` | `--omega-errors-text` |
| `--omega-errors-border` | `--omega-border-width solid --omega-danger` |
| `--omega-errors-border-block-start`, `-inline-end`, `-block-end`, `-inline-start` | `--omega-errors-border` |
| `--omega-errors-radius` | `--omega-radius` |
| `--omega-errors-padding` | `--omega-space-3` |
| `--omega-errors-shadow` | `none` |

A border token holds the whole border, as the CSS property does. A summary with only a thick line at its start:

```css
[data-omega-form="summary"] {
  --omega-errors-border: 0 none;
  --omega-errors-border-inline-start: 4px solid var(--omega-danger);
  --omega-errors-radius: 0;
}
```

- The example is on the summary itself, not on `:root`, so that its line takes the `--omega-danger` of the form it is in.
- The links stay underlined: colour alone doesn't say they are links.
- A custom summary that writes `data-omega-form="errors"` gets the same look and the same tokens.
- The message under a field uses `--omega-danger` and `--omega-font-size-small`.

## Motion

Motion is on by default, and one token turns it off. Every duration is multiplied by `--omega-speed`:

```css
transition: border-color calc(var(--omega-time-fast) * var(--omega-speed));
```

```css
@media (prefers-reduced-motion: reduce) {
  :root { --omega-speed: 0; }
}
```

An app that wants no motion writes `--omega-speed: 0`, on `:root` or on one form. It multiplies a time, so `0.5` is twice as fast and `2` is twice as slow.

| Element | Motion |
|---|---|
| Hover, border and background | in 125ms, out 300ms |
| Pressing a button | 1px down, almost at once |
| Popup opening | fades in, moving 4px, 200ms |
| Popup closing | fades out, 125ms |
| Error under a field appearing | fades in and opens from no height, 200ms. Where a height can't move to `auto`, today Safari and Firefox, it only fades |
| Summary appearing | fades in, 200ms. It never opens: it takes the focus at once, and the browser would scroll to a closed box |
| Loading | spinner, `linear`, 1s a turn |
| Focus ring | fades in, 200ms, and grows outwards by 2px in the first half; goes away at once |

- With `--omega-speed: 0` everything is immediate, fades included, and the spinner is a still ring. `Status` says in words that the form is saving. This replaces the separate fades for reduced motion.
- An app that sets a speed other than `0` also overrides the `0` of reduced motion, since its CSS wins over our layer. The documentation says to write it inside `@media (prefers-reduced-motion: no-preference)`.
- Properties are listed one by one, never `all`. Only `transform`, `opacity` and colours, and the height of an error that appears.
- The error uses a keyframe with only `from`. It fades in when it appears, not every time its text changes.
- Popups use transitions on `data-starting-style` and `data-ending-style`. Effect UI keeps a closing popup on the page until its transitions end (`kit/internal/transition.ts`). The autocompletes use the same helper (`kit/internal/combobox.ts`). Tried on `multiple` and `autocomplete` on 2026-12-23: the popup is still open while it fades. Afterwards it stays in the DOM as a closed popover.

## Documentation

A Storybook section, *Styling* (`stories/styling`), and a short section in the README that links to it. In English, like the rest. Six pages, *Basics*, *Custom theme*, *Rules*, *Parts*, *Frameworks* (Tailwind 4, shadcn/ui, Bootstrap 5, CSS Modules) and *Vite*, with many complete examples, for people and for AI (Davide, 2026-12-24). They cover:

1. **Importing** the file: optional and recommended, and what the form looks like without it.
2. **Tokens**: the full table, and overriding them on `:root` and on one container.
3. **Layers**: why CSS outside a layer always wins, and why a reset must then be in an earlier one, with the example of `font: inherit`, which would undo the 16px minimum:

   ```css
   @layer reset, omega-form;

   @import "./reset.css" layer(reset);
   @import "@omega-effect/form/omega-form.css";
   ```

4. **Tailwind 4**: the order to declare, before the imports, and what goes wrong without it. If `omega-form` ends up before `base`, Tailwind's reset wins over our styles. If it ends up after `utilities`, a utility class can't change a control.

   ```css
   @layer theme, base, omega-form, components, utilities;

   @import "tailwindcss";
   @import "@omega-effect/form/omega-form.css";
   ```

   With an example of utilities on one field, through `attrs: { class: "…" }`.

5. **Dark mode**: `color-scheme`, for the whole app and for one part.
6. **The error summary**: its tokens, with the example above.
7. **Motion**: `--omega-speed`, how to turn everything off, and how to change the speed without losing reduced motion.
8. **`data-omega-form`**: the list of the hooks, for a custom wrapper, summary or renderer.

The story *Step buttons* stops saying that OmegaForm has no stylesheet. The import path `@omega-effect/form/omega-form.css` starts working with the package, in phase 8.

## Checks

In Chromium, with the real file:

- CSS outside a layer wins, and a reset in an earlier layer loses.
- A field in a parent with text of 14px is 16px, in one of 20px it is 20px.
- Controls are at least 44px tall, also with a root text of 14px; with the root text at 200% nothing overflows a container of 320px.
- An input with a maximum length of 5 is narrower than one without, and one of 255 is as wide as one without.
- Without the stylesheet, an input with a maximum length of 255 doesn't leave a page of 320px.
- A custom summary without hooks gets no border or colour from us, and still shows the focus ring, after submitting with the mouse and with the keyboard.
- An empty summary and an empty status take no space.
- Contrast of the colour pairs, in light and dark, and of a control inside a dark page without `color-scheme`.
- With reduced motion, and with `--omega-speed: 0` on one container, no animation or transition runs.
- Each side of the summary's border changes on its own, and `--omega-danger` alone changes all four.
- A selector of a single element, such as `input`, written later in our layer wins over ours.
- For `multiple`: the opacity is between 0 and 1 while the popover is still open, and then it closes.
- `--omega-step` in its four values.
- Right-to-left: the ×, the step buttons and the error line change side.
- A popup with 60 options scrolls inside the window.

By hand: the stories in light and dark, and the Tailwind example in a throwaway project outside the repository, so that Tailwind isn't a dependency. Playwright's Chromium doesn't reproduce the iOS zoom: to try once on an iPhone.

`stories/form/form.css` keeps only what belongs to the page of a story. `stars.css` and `translations.css` stay.

## Left to the builder

The exact colours and curves, the order of the rules, and whether a test reads a computed style or a screenshot.
