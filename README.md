<h1><img src="assets/logo.svg" alt="OmegaForm" width="176"></h1>

OmegaForm is a form library built on [Effect](https://effect.website) and Effect UI, designed for modern mixed human/agentic workflows. It turns an Effect Schema into a strictly typed form with validation, error summaries, focus management, saving states and server rejections built in. It is strongly opinionated to guarantee a compact, accessible and consistent UX.

**[Quick start →](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-quick-start--docs)** · **[Try the interactive demo →](https://makhbeth.github.io/omegaform/)**

```ts
import { Schema } from "effect"
import { OmegaForm } from "@omega-effect/form"

const Invite = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  role: Schema.Literals(["Member", "Admin"]),
  note: Schema.NullOr(Schema.String)
})

const InviteForm = OmegaForm.init().make("InviteForm", Invite, {
  save: (invite) => SaveInvite.make({ invite })
})

// Inside an Effect UI component view:
InviteForm.Form(h, {
  props: { initial: { name: "Ada" } },
  onEmit: { Submitted: ({ value }) => Message.Sent({ summary: value }) },
  view: ({ root, submit }) =>
    root(h.form).children(
      InviteForm.AutoGen(h),
      InviteForm.Errors(h),
      submit(h.button).children("Send invite"),
      InviteForm.Status(h)
    )
})
```

Full runnable component (including `SaveInvite` and `Message`): [stories/intro/invite.ts](stories/intro/invite.ts).

<a href="https://makhbeth.github.io/omegaform/">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.png">
  <img src="assets/demo-light.png" width="460" alt="OmegaForm Invite demo showing visible labels, radio choices for Role, optional Note marker, and Send invite button">
</picture>
</a>

<!-- readme-hero-end -->

## Why OmegaForm

Because `effect` is its only runtime dependency, OmegaForm brings the full Effect model straight into your forms: schemas as the single source of truth, end-to-end type safety on paths and decoded values, typed errors and Effect commands for saving. The [core](src/core/index.ts) derives field metadata and labels from an Effect schema, keeps a draft of what people enter, and decodes that draft into a typed value or a list of errors.

- **Efficient by design.** Stop reinventing form wiring on every screen. The API is intentionally short: bind fields by path or use `AutoGen` and let the library handle the rest. That means less boilerplate for humans to read and maintain, and far fewer generated tokens and lines of code for coding agents (see the [benchmark](#ai-agent-and-code-benchmark)).
- **Deterministic, tested UX and accessibility.** Established form UX patterns (visible labels, ARIA wiring, focus management, submit-time validation, error summaries and saving states) are built in and verified by browser tests. Instead of leaving subtle interaction and accessibility details to non-deterministic AI output, OmegaForm turns them into deterministic, reusable behaviour.
- **Strictly typed end to end.** Field paths, initial values, input bindings and decoded payloads are all checked against the schema at compile time. An AI cannot hallucinate field names or attach an input to the wrong form: it simply will not compile. That cuts down the tests you need to write for form wiring.

Effect UI already provides headless form primitives (`effect/ui/kit`) and a `Validation` module. See [OmegaForm and Effect UI](docs/effect-ui.md) for how they differ, what OmegaForm builds on from the kit, and when to use each.

## Example

When you want explicit control over every field's placement, bind each field by typed path with `Input`:

```ts
import { Schema } from "effect"
import { OmegaForm } from "@omega-effect/form"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const form = OmegaForm.init()
const SignupForm = form.make("SignupForm", Signup)

// Inside an Effect UI component view:
SignupForm.Form(h, {
  props: { initial: { name: "Ada" } },
  onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
  view: ({ root, submit }) =>
    root(h.form).children(
      SignupForm.Input(h, "name"),
      SignupForm.Input(h, "email"),
      SignupForm.Input(h, "nickname"),
      SignupForm.Errors(h),
      submit(h.button).children("Sign up")
    )
})
```

Field paths, initial values and the decoded `Submitted` payload are all type-checked against `Signup`. Pass a `save` Effect command to `make` to also handle loading state, disabled fields, focus preservation, `SignupForm.Status(h)` and server-side `OmegaForm.Rejected` errors.

For a form with nothing special, such as one in a backoffice, `AutoGen` draws every field of the schema, lists, unions and nested structs included. You write by hand only what differs:

```ts
SignupForm.Form(h, {
  view: ({ root, submit }) =>
    root(h.form).children(
      SignupForm.AutoGen(h, {
        order: ["email"],
        draw: { nickname: (path) => SignupForm.Input(h, path, { hint: "Everybody can see it" }) }
      }),
      SignupForm.Errors(h),
      submit(h.button).children("Sign up")
    )
})
```

The options, each with an example, are in [AutoGen](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-autogen-basics--docs).

## Principles

- **User-centric.** When the needs of the person filling in the form and the developer's convenience conflict, the person wins. The [UX principles](#ux-principles) spell out what that means.
- **Write your schema once.** Fields, labels, types and validation all come from the same Effect schema. Nothing is declared twice.
- **If it compiles, it works.** A wrong path, initial value or binding is a compile error, not a bug to find in the browser.
- **Accessible by default.** Labels, focus and error messages work without setup. You don't have to remember to turn them on.
- **Opinionated, with a way out.** There is one recommended way to do things, and custom renderers for when it doesn't fit.

## Styling

OmegaForm has an optional stylesheet, and we recommend it: a neutral look in light and dark, which an app changes with CSS custom properties. Without it, a form works the same and looks like plain HTML.

```ts
import "@omega-effect/form/omega-form.css"
```

It lives in the layer `omega-form`, so any CSS outside a layer wins over it. Put a reset in an earlier layer:

```css
@layer reset, omega-form;
```

With Vite, add [`cssTarget`](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-styling-vite--docs) to its config, or the production build can lose the colors.

An app that styles with classes, as with Tailwind, sets them once in `OmegaForm.init({ classes })`: see [Classes](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-styling-classes--docs).

Tokens, dark mode, motion and the hooks for custom parts are in [Styling](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-styling-basics--docs).

## Linting

Some mistakes compile and still hurt people who fill in the form, such as a disabled submit button. The package has an oxlint plugin with 16 rules that find them and say what to write instead. One line in `.oxlintrc.json` turns them on:

```json
{ "extends": ["./node_modules/@omega-effect/form/oxlint.json"] }
```

The rules, each with an example, start from [Setup](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-linting-setup--docs).

## UX principles

These principles guide both built-in controls and custom renderers. The Effect UI components are still in development. The [roadmap](TODO.md) tracks what’s implemented.

### Make every control understandable

- Give every field a visible, descriptive label in sentence case. Link it to the control with `for` and a unique `id`. Keep the label visible when the field is filled. Mark optional fields with `(optional)` (translated via `trans`) rather than marking required fields with `*`.
- Use persistent text instead of `placeholder` attributes: a `hint` above the control for what people must know before they fill it in ("At least 14 characters"), a `tip` below it for advice they can ignore ("Three random words are easy to remember").
- Make the **default**, **hover**, **focus**, **filled** and **error** states distinguishable. A focused field with an error should still look focused.
- Explain each error in text and say how to fix it when possible. Colour alone is insufficient. Mark the field with `aria-invalid` and link the visible message through `aria-describedby`.
- Put the error summary at the end of the form, right before its buttons, so people find it where they pressed submit. Link each entry to its control with `<a href="#id">`.
- Keep inputs and buttons enabled unless you can explain why they are unavailable. Put the reason where people can read it without interacting with the disabled control. Let people submit an incomplete form to find out what needs fixing.
- Avoid reset buttons on regular forms: people rarely need them and can click them by mistake.
- While a form is saving, disable its fields and show the submit button as loading. Keep that button focusable with `aria-disabled="true"` instead of `disabled`, ignore further presses, and say in text that the form is saving. Never leave keyboard focus on a field that has just been disabled.
- Avoid toggle switches. Use a checkbox for an opt-in preference that takes effect after saving, radio buttons for an explicit yes/no choice, or a toggle button with a clear verb for an immediate in-page action.
- Show the options. Use radio buttons for one choice and checkboxes for several, even when the list is long. For lists too long for the page, use an autocomplete. A [select is the last resort](https://adamsilver.io/articles/form-design-from-zero-to-hero-all-in-one-blog-post/). OmegaForm draws one only when asked.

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
| Submitting | Validate the entire draft. If validation fails, show the errors and move the focus to the error summary, or to the first invalid control when the form has no summary. |
| Correcting an error | Recheck on value changes. Update existing messages and remove each one as soon as its cause is fixed. Save new errors for the next submit or applicable blur. |
| Reset | Restore the initial values, clear errors and return to the initial validation behaviour. |

For example, if two passwords differ, editing either one can resolve the mismatch. Once all reported errors are resolved, typing no longer triggers validation. Server errors stay visible until the relevant value changes or the form resets.

### Review before sending

Every multi-step form ends with a review step. Show the answers, mask secrets and let people go back to edit without losing their work. Submitting an intermediate step advances to the next one. Only confirmation on the review step sends the form.

## AI agent and code benchmark

Measured on a realistic `Supplier` form (text, email pattern, radio enum, repeatable `contacts` array with `minLength(1)`, tagged union `payout` branches, nullable `notes`, saving state and server `Rejected` errors) verified in Chromium against a shared 13-test suite split into **7 core functionality/a11y checks** and **6 OmegaForm UX checks** (`gpt-6.3-astra`, `codex-cli 0.180.0`, 3 interleaved runs per arm; [full benchmark, methodology and replayable candidates](docs/benchmark.md)):

| Comparison (same 13 Chromium checks) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Reference file (`AutoGen` / explicit `Input`)** | 384 LOC (3,734 lexical units) | **29 / 51 LOC** (**283 / 516** lexical units) | **13.2× / 7.5× fewer LOC** |
| **AI agent (detailed spec) — output tokens** | 4,506 [4,106–5,382] | **369** [352–369] | **12.2× fewer** (-91.8%) |
| **AI agent (detailed spec) — total tokens** | 19,490 (14,984 in) | **15,770** (15,401 in) | **-19.1%** |
| **AI agent (detailed spec) — generated LOC** | 568 [561–686] | **45** [45–45] | **12.6× fewer** (-92.1%) |
| **AI agent (detailed spec) — TS errors (total / median)** | 16 / 4 | **0 / 0** | **0 compile errors** |
| **AI agent (detailed spec) — full pass (0 TS err & 13/13)** | 1 / 3 | **3 / 3** | **100% vs 33%** |
| **AI agent (detailed spec) — generation time** | 95.1 s | **12.0 s** | **7.9× faster** |

On a shorter natural product prompt (without enumerating OmegaForm's 12 UX rules), the manual arm passed 7/7 core functionality/a11y checks on all 3 runs, but scored 4/6 on OmegaForm UX checks (placing the error summary at the top/outside the form and using native `disabled` on the saving button), produced 19 TypeScript errors across 2 of 3 runs (0/3 full pass), and used **13.8× more output tokens** (5,350 vs 389) and **13.8× more LOC** (660 vs 48), while OmegaForm passed 0 TS errors and 13/13 checks on 3/3 runs.
