<h1><img src="assets/logo.svg" alt="OmegaForm" width="200"></h1>

OmegaForm is a form framework for Effect schemas. The [core](src/core/index.ts) derives field metadata and labels, keeps a draft of what people enter, and decodes that draft into a typed value or a list of errors.

## UX principles

These principles guide both built-in controls and custom renderers. The Effect UI components are still in development. The [roadmap](TODO.md) tracks what’s implemented.

### Make every control understandable

- Give every field a visible, descriptive label. Link it to the control with `for` and a unique `id`. Keep the label visible when the field is filled.
- Make the **default**, **hover**, **focus**, **filled** and **error** states distinguishable. A focused field with an error should still look focused.
- Explain each error in text and say how to fix it when possible. Colour alone is insufficient. Mark the field with `aria-invalid` and link the visible message through `aria-describedby`.
- Put the error summary at the end of the form, right before its buttons, so people find it where they pressed submit.
- Keep inputs and buttons enabled unless you can explain why they are unavailable. Put the reason where people can read it without interacting with the disabled control. Let people submit an incomplete form to find out what needs fixing.
- While a form is saving, disable its fields and show the submit button as loading. Keep that button focusable, ignore further presses, and say in text that the form is saving. Never leave keyboard focus on a field that has just been disabled.
- Prefer a checkbox for a yes/no choice. Reserve switches for changes with an immediate, obvious effect, such as a live theme change. Use a checkbox for a preference that takes effect after saving.

### Support keyboard use throughout

Every control must be reachable and operable by keyboard. **Universal Focus** means every interactive element on the page has a consistent, visible focus indicator. That includes links, buttons, custom controls and actions such as removing a row.

Use a native `<form>` and submit button. **Enter** in a single-line input submits the form. In a `<textarea>` it inserts a newline. Preserve Enter when someone is confirming composed text or choosing a suggestion.

### Respect what people type

- Preserve the text people enter, including pasted values and unfinished numbers like `-` or `1,`. Accept both `.` and `,` as decimal separators. Avoid forced formatting and silent corrections.
- Default to `autocapitalize="none"`, `autocorrect="off"` and `spellcheck="false"`. Allow per-field overrides for prose such as comments.
- Set the appropriate HTML `autocomplete` token whenever the field’s purpose is known. Examples include `email`, `postal-code`, `current-password` and `new-password`.

### Validate on submit

Let people finish entering a value before showing an error. Once they see an error, tell them as soon as they have fixed it.

| Interaction | What happens |
| --- | --- |
| Focus | Keep the message visible. Focusing a field never validates it or clears its errors. |
| Typing | Update the draft without running validation while there are no visible schema errors. |
| Leaving a field | Validate on blur only when the edited value drives another part of the UI, such as a filter or a form branch. Show feedback for that field only. |
| Submitting | Validate the entire draft. If validation fails, show the errors and focus the first invalid control. |
| Correcting an error | Recheck on value changes. Update existing messages and remove each one as soon as its cause is fixed. Save new errors for the next submit or applicable blur. |
| Reset | Restore the initial values, clear errors and return to the initial validation behaviour. |

For example, if two passwords differ, editing either one can resolve the mismatch. Once all reported errors are resolved, typing no longer triggers validation. Server errors stay visible until the relevant value changes or the form resets.

### Review before sending

Every multi-step form ends with a review step. Show the answers, mask secrets and let people go back to edit without losing their work. Submitting an intermediate step advances to the next one. Only confirmation on the review step sends the form.
