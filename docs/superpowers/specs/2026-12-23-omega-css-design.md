# `omega.css`: the default stylesheet

Phase 5 of the [TODO](../../../TODO.md). It details [Wrapper and CSS](2026-12-16-omegaform-effect-ui-design.md#wrapper-and-css) and replaces its `omega-*` classes with `data-omega` attributes.

**(call)** marks a choice Davide hasn't made: the author of this document proposes it.

## Why

OmegaForm draws working, accessible HTML with no style. Whoever uses it has to write the CSS of every control, popups included, and the only example is the CSS of the stories. An app should import one file, get a good form, and make it look like its own by changing a few variables.

It comes before arrays, unions and AutoGen, which will style their parts with the tokens defined here.

## Goals

- One optional file, `src/ui/omega.css`, that covers every built-in input, the wrapper, the summary, the status and the submit button.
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
| **`data-omega` attributes** | Already on the choices, date, time, popups and the step and clear buttons; an app's classes can't remove them | Less usual to write |
| Bare elements, `form > div > label` | No change to the DOM | Styles the app's own elements inside the form, and breaks when the DOM changes. It is what the stories do today |

**`data-omega` (call).** The exact names were left to the implementer.

## Hooks

New values, next to the existing `choices`, `date`, `time`, `step`, `clear`, `positioner` and `popup`:

| Value | Element |
|---|---|
| `form` | the `root` part |
| `submit` | the `submit` part |
| `field`, `label`, `hint`, `error`, `tip` | the default wrapper, and the checkbox, which draws its own |
| `control` | the keyed `div` around the control |
| `input` | the text inputs, textarea, select, and the triggers and inputs of `multiple` and the autocompletes |
| `number`, `range` | the `div` that joins the input with its buttons or its value |
| `summary` | the container of the errors |
| `status` | the saving status |

- Only the built-in renderers mark their controls. A custom renderer stays unstyled unless it writes `data-omega="input"` itself, which is public and documented.
- A custom wrapper or summary writes the same values on its own elements to get the same style, or leaves them out.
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
| `--omega-size-control` | `2.75rem` (44px) |
| `--omega-width-field` | `24rem` |
| `--omega-width-number` | `10rem` |
| `--omega-space-1` … `-4` | `0.25rem`, `0.5rem`, `0.75rem`, `1rem` |
| `--omega-padding-inline` | `12px` |
| `--omega-radius` | `6px` |
| `--omega-border-width` | `1px` |
| `--omega-text`, `--omega-text-muted` | the app's `currentcolor`; a softer grey |
| `--omega-surface`, `--omega-surface-hover` | background of controls and popups |
| `--omega-border`, `--omega-border-hover` | |
| `--omega-accent`, `--omega-on-accent` | submit, checked, highlighted option |
| `--omega-danger` | |
| `--omega-focus` | not defined: falls back to the accent |
| `--omega-shadow-popup` | |
| `--omega-ease`, `--omega-ease-enter` | our own curves, stronger than the CSS keywords |
| `--omega-time-fast`, `--omega-time-enter`, `--omega-time-slow` | `125ms`, `150ms`, `300ms` |

`--omega-step` keeps its four values and isn't defined on `:root` either.

- **A token never reads another token.** On `:root` it would be resolved there, and overriding the first one on a container would not change the second. A rule does it instead: `var(--omega-focus, var(--omega-accent))`.
- `rem` for what grows with the text: sizes, widths, vertical space. `px` for borders and horizontal padding, which would otherwise take room from enlarged text.
- `max(16px, 1em)` is the size inherited from the parent, but at least 16px, because iOS zooms the page when a smaller field takes the focus. It goes on the `input` hook, after `font: inherit`. Buttons only inherit.

## Colours

- Written in `oklch()`, in pairs with `light-dark()`.
- They follow the `color-scheme` of the app, not the system: a light-only app never gets a dark form. An app that supports both writes `color-scheme: light dark`.
- Where `light-dark()` is missing, `@supports` leaves the light values.
- Contrast in both schemes: at least 4.5:1 for text, 3:1 for borders of controls and the focus ring.
- One shadow, on the popups. In dark, a lighter surface and the border separate them from the page.

## Layout

- Fields are stacked, with the space between them set by the form.
- `min-height`, never `height`. Every control and every option is at least 44px tall on any device. The exception is `--omega-step: stacked`, with buttons of 24px each.
- A control is as wide as its field, up to `--omega-width-field`, and never wider than its container.
- **Width by content (call):** a one-line text input whose schema has a maximum length gets the HTML attribute `size` with that length, and CSS gives it `width: auto; max-width: 100%`. It works without the stylesheet too. `attrs: { size }` overrides it. `size` limits nothing that people type.
- Numbers, dates and times have their own width.
- Logical properties throughout, so right-to-left works.
- The popups and `--omega-step` rules move here from `stories/form/form.css`.

## States

| State | Look |
|---|---|
| Hover | darker border, only on what can be used and only with `@media (hover: hover)`, so that it doesn't stick after a tap **(call)** |
| Focus | an outline of 3px, 2px away, through `:focus-visible`. On the joined number control it goes around the whole of it |
| Filled | the value at full contrast; checked radio buttons and checkboxes in the accent **(call)** |
| Error | border in the danger colour, and the message in words. With the focus, both the border and the ring show |
| Disabled | muted text and surface |
| Saving | the submit button keeps its look and shows the spinner |
| Highlighted option | accent surface, and a transparent outline that Windows high contrast makes visible **(call)** |

## Motion

Approved by Davide on 2026-12-23, except the closing of the popups.

| Element | Motion | With reduced motion |
|---|---|---|
| Hover, border and background | in 125ms, out 300ms | the same |
| Pressing a button | 1px down, almost at once | colour only |
| Popup opening | fades in, moving 4px, 150ms | fades in |
| Popup closing **(call)** | fades out, 125ms | the same |
| Error appearing | fades in, 150ms | the same |
| Loading | spinner, `linear` | fades in and out |
| Focus ring | none | none |

- No motion by default. What moves is added inside `@media (prefers-reduced-motion: no-preference)`. Today the spinner of the stories only slows down.
- Properties are listed one by one, never `all`. Only `transform`, `opacity` and colours: never a height.
- The error uses a keyframe with only `from`. It fades in when it appears, not every time its text changes.
- Popups use transitions on `data-starting-style` and `data-ending-style`. Effect UI keeps a closing popup on the page until its transitions end (`kit/internal/transition.ts`). To confirm with the autocompletes, whose popup is another component: if it doesn't hold there, they close at once.

## Documentation

A Storybook page, *Styling* (`stories/styling.mdx`), and a short section in the README that links to it. In English, like the rest. It covers:

1. **Importing** the file, and what the form looks like without it.
2. **Tokens**: the full table, and overriding them on `:root` and on one container.
3. **Layers**: why CSS outside a layer always wins, and why a reset must then be in an earlier one, with the example of `font: inherit`, which would undo the 16px minimum:

   ```css
   @layer reset, omega-form;

   @import "./reset.css" layer(reset);
   @import "omegaform/omega.css";
   ```

4. **Tailwind 4**: the order to declare, before the imports, and what goes wrong without it. If `omega-form` ends up before `base`, Tailwind's reset wins over our styles. If it ends up after `utilities`, a utility class can't change a control.

   ```css
   @layer theme, base, omega-form, components, utilities;

   @import "tailwindcss";
   @import "omegaform/omega.css";
   ```

   With an example of utilities on one field, through `attrs: { class: "…" }`.

5. **Dark mode**: `color-scheme`, for the whole app and for one part.
6. **`data-omega`**: the list of the hooks, for a custom wrapper, summary or renderer.

The story *Step buttons* stops saying that OmegaForm has no stylesheet. The import path `omegaform/omega.css` starts working with the package, in phase 8.

## Checks

In Chromium, with the real file:

- CSS outside a layer wins, and a reset in an earlier layer loses.
- A field in a parent with text of 14px is 16px, in one of 20px it is 20px.
- Controls are at least 44px tall; with the root text at 200% nothing overflows a container of 320px.
- An input with a maximum length of 5 is narrower than one without, and one of 500 doesn't leave its container.
- Contrast of the colour pairs, in light and dark.
- With reduced motion no `transform` changes and nothing spins.
- A popup closes, and leaves the page, with and without the stylesheet, for `multiple` and both autocompletes.
- `--omega-step` in its four values.
- Elements outside the form, and the app's own inside it, keep their computed style.

By hand: the stories in light and dark, and the Tailwind example in a throwaway project outside the repository, so that Tailwind isn't a dependency. Playwright's Chromium doesn't reproduce the iOS zoom: to try once on an iPhone.

`stories/form/form.css` keeps only what belongs to the page of a story. `stars.css` and `translations.css` stay.

## Left to the builder

The exact colours and curves, the order of the rules, and whether a test reads a computed style or a screenshot.
