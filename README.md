<h1><img src="assets/logo.svg" alt="OmegaForm" width="176"></h1>

OmegaForm is a form library built on [Effect](https://effect.website) and Effect UI. It is designed for mixed human and agentic workflows, where people and coding agents write code together. It turns an Effect Schema into a strictly typed form. Validation, error summaries, focus management, saving states and server rejections are built in. OmegaForm is strongly opinionated, so every form is accessible and delivers a consistent UX.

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

const InviteForm = OmegaForm.make("InviteForm", Invite, {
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

For the full component, see [stories/intro/invite.ts](stories/intro/invite.ts).

<a href="https://makhbeth.github.io/omegaform/">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.png">
  <img src="assets/demo-light.png" width="460" alt="OmegaForm Invite demo showing visible labels, radio choices for Role, optional Note marker, and Send invite button">
</picture>
</a>

<!-- readme-hero-end -->

## Why OmegaForm

OmegaForm brings the full Effect model into your forms, and `effect` is its only runtime dependency. The schema is the single source of truth. Paths and decoded values are type-safe from end to end. Errors are typed, and you save with Effect commands. "If you can express it in a Schema, it can become a form" is the dream.

The [core](src/core) derives field metadata from an Effect schema. It keeps a draft of what people enter. It then decodes that draft into a typed value or a list of errors.

- **Efficient by design.** You don't have to wire up a form again on every screen. The API is intentionally small: bind fields by path or use `AutoGen`, and let the library handle the rest. People have less boilerplate to read and maintain. Coding agents generate far fewer tokens and lines of code (see the [benchmark](#ai-agent-and-code-benchmark)).
- **Predictable, tested UX and accessibility.** OmegaForm includes established UX patterns for forms: visible labels, ARIA attributes, focus management, validation on submit, error summaries and saving states. Browser tests verify them. AI output varies from one run to the next, so you don't have to rely on it for subtle details of interaction and accessibility. Every form behaves the same way.
- **Strictly typed end to end.** TypeScript checks field paths, initial values, input bindings and decoded payloads against the schema. If a coding agent invents a field name or attaches an input to the wrong form, the code does not compile. You therefore need to write fewer tests for the wiring of your forms. And for what TypeScript can't check, we provide lint rules.

Effect UI already provides headless primitives for forms (`effect/ui/kit`) and a `Validation` module. [OmegaForm and Effect UI](docs/effect-ui.md) explains how they differ, which parts of the kit OmegaForm uses, and when to use each one.

## Example

When you want to place every field yourself, bind each one with `Input` and its typed path:

```ts
import { Schema } from "effect"
import { OmegaForm } from "@omega-effect/form"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  nickname: Schema.NullOr(Schema.String)
})

const SignupForm = OmegaForm.make("SignupForm", Signup)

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

### Only what a page needs

`OmegaForm` has everything in one object, which adds about 40 kB to a page. You can also write the form with small modules, like those of Effect itself. A page then loads only what it names, and a form with one text field adds about 6 kB:

```ts
import * as Feedback from "@omega-effect/form/Feedback"
import * as Form from "@omega-effect/form/Form"
import * as Input from "@omega-effect/form/Input"
import * as Messages from "@omega-effect/form/Messages"

const SignupForm = Form.make("SignupForm", Signup).pipe(Form.withMessages(Messages.english))

// Inside an Effect UI component view:
SignupForm(h, {
  props: { initial: { name: "Ada" } },
  onEmit: { Submitted: ({ value }) => Message.SignedUp({ name: value.name }) },
  view: ({ root, submit }) =>
    root(h.form).children(
      Input.text(SignupForm, "name"),
      Input.email(SignupForm, "email"),
      Input.text(SignupForm, "nickname"),
      Feedback.errors(SignupForm),
      submit(h.button).children("Sign up")
    )
})
```

`OmegaForm` is made of these modules, so a form acts the same in both ways. See [Modules](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-modules-overview--docs) for all of them, and for a small and a large form written in both ways.

### Several forms

`make` creates one form. When several forms share translations, classes or custom inputs, set them once with `init`, then call `make` on the result:

```ts
// form.ts
export const form = OmegaForm.init({ trans: italian, classes: { label: "font-medium" } })

// login.ts
const LoginForm = form.make("LoginForm", Login)
```

If a group of forms needs more settings, use `form.extend`: see [Shared setup](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-customization-shared-setup--docs). If people can change the language in your app, see [Live switch](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-translations-live-switch--docs).

TypeScript checks field paths, initial values and the decoded `Submitted` payload against `Signup`.

To let the form save by itself, pass `save` to `make`. It is a function that returns an Effect command. While the form saves, OmegaForm shows the loading state, disables the fields and preserves the focus. `SignupForm.Status(h)` announces that the form is saving. If the server refuses the values with `OmegaForm.Rejected`, the form shows the errors.

Some forms need nothing special, such as those in a back office. For these, `AutoGen` draws every field of the schema, including lists, unions and nested structs. You write by hand only the fields that differ:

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

For all the options, each with an example, see [AutoGen](https://makhbeth.github.io/omegaform/?path=/docs/omegaform-autogen-basics--docs).

## Principles

- **User-centric.** The needs of the person who fills in the form come before the convenience of the developer. The [UX principles](#ux-principles) explain what that means in practice.
- **Write your schema once.** Fields, labels, types and validation all come from the same Effect schema. You never declare anything twice.
- **If it compiles, it works.** A wrong path, initial value or binding is a compile error, not a bug that you have to find in the browser.
- **Accessible by default.** Labels, focus and error messages work without setup. You don't have to remember to turn them on.
- **Opinionated, with a way out.** There is one recommended way to do things. When it doesn't fit, you can write a custom renderer.

## UX principles

These principles guide both built-in controls and custom renderers. The Effect UI components are still in development. The [roadmap](TODO.md) shows which parts are ready.

### Make every control understandable

- Give every field a visible, descriptive label in sentence case. Link it to the control with `for` and a unique `id`. Keep the label visible when the field is filled. Mark optional fields with `(optional)`, which you can translate with `trans`. Don't mark required fields with `*`.
- Use text that stays visible instead of `placeholder` attributes. Put a `hint` above the control for what people must know before they fill it in ("At least 14 characters"). Put a `tip` below it for advice that they can ignore ("Three random words are easy to remember").
- Make the **default**, **hover**, **focus**, **filled** and **error** states distinguishable. A focused field with an error should still look focused.
- Explain each error in text and, when possible, say how to fix it. Colour alone is not enough. Mark the field with `aria-invalid` and link the visible message through `aria-describedby`.
- Put the error summary at the end of the form, right before its buttons. People then find it close to the button that they have just pressed. Link each entry to its control with `<a href="#id">`.
- Keep inputs and buttons enabled unless you can explain why they are unavailable. Put the reason where people can read it without interacting with the disabled control. Let people submit an incomplete form to find out what they need to fix.
- Avoid reset buttons on regular forms: people rarely need them and can click them by mistake.
- While a form is saving, disable its fields and show the submit button as loading. Use `aria-disabled="true"` on that button instead of `disabled`, so that it can keep the focus. Ignore further presses, and say in text that the form is saving. Never leave keyboard focus on a field that you have just disabled.
- Avoid toggle switches. If people turn on a preference that takes effect after saving, use a checkbox. If they must answer yes or no, use radio buttons. If an action takes effect immediately and you really must use a toggle, label it with a clear verb.
- Show the options. Use radio buttons for one choice and checkboxes for several, even when the list is long. If a list is too long for the page, use an autocomplete. A [select is the last resort](https://adamsilver.io/articles/form-design-from-zero-to-hero-all-in-one-blog-post/). OmegaForm draws one only when you ask for it.

### Support keyboard use throughout

People must be able to reach and operate every control with the keyboard. **Universal Focus** means that every interactive element on the page has a consistent, visible focus indicator. This includes links, buttons, custom controls and actions such as removing a row.

Use a native `<form>` and submit button. **Enter** in a single-line input submits the form. In a `<textarea>` it inserts a newline. Don't submit the form when someone presses Enter to confirm composed text or to choose a suggestion.

### Respect what people type

- Preserve the text that people enter, including pasted values and unfinished numbers like `-` or `1,`. Accept both `.` and `,` as decimal separators. Don't reformat or correct the text silently.
- Default to `autocapitalize="none"`, `autocorrect="off"` and `spellcheck="false"`. Allow developers to change these values on fields for prose, such as comments.
- Set the right HTML `autocomplete` token whenever you know the purpose of the field. Examples include `email`, `postal-code`, `current-password` and `new-password`.

### Validate on submit

Let people finish entering a value before you show an error. Once they see an error, tell them as soon as they have fixed it.

| Interaction | What happens |
| --- | --- |
| Focus | Keep the message visible. Focusing a field never validates it or clears its errors. |
| Typing | Update the draft. Don't run validation while no schema errors are visible. |
| Leaving a field | Validate on blur only when the edited value changes another part of the UI, such as a filter or a branch of the form. Show feedback for that field only. |
| Submitting | Validate the entire draft. If validation fails, show the errors and move the focus to the error summary. If the form has no summary, move the focus to the first invalid control. |
| Correcting an error | Check again each time the value changes. Update the existing messages, and remove each one as soon as people fix its cause. Show new errors only at the next submit, or on a blur that validates. |
| Reset | Restore the initial values, clear errors and return to the initial validation behaviour. |

For example, if two passwords differ, people can fix the mismatch by editing either one. Once people have fixed all the errors that they can see, typing no longer triggers validation. Server errors stay visible until the relevant value changes or the form resets.

### Review before sending

End every multi-step form with a review step. Show the answers, mask secrets and let people go back to edit without losing their work. When people submit an intermediate step, take them to the next one. Send the form only when they confirm on the review step.

## AI agent and code benchmark

We compared OmegaForm with Effect UI code written by hand, on a realistic `Supplier` form. The form has text fields, an email pattern, radio buttons, a list of `contacts` with at least one row, a tagged union for `payout` and an optional `notes` field. It also has a saving state and shows `Rejected` errors from the server.

Every version runs against the same 13 tests in Chromium. **7 checks** cover core functionality and accessibility, and **6 checks** cover the UX rules of OmegaForm. The agent was `gpt-6.3-astra` on `codex-cli 0.180.0`, with 3 interleaved runs for each approach. The [full benchmark](docs/benchmark.md) describes the method and explains how to replay the results.

| Comparison (same 13 Chromium checks) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Reference file (`AutoGen` / explicit `Input`)** | 384 LOC (3,734 lexical units) | **29 / 51 LOC** (**283 / 516** lexical units) | **13.2× / 7.5× fewer LOC** |
| **AI agent (detailed spec) — output tokens** | 4,506 [4,106–5,382] | **369** [352–369] | **12.2× fewer** (-91.8%) |
| **AI agent (detailed spec) — total tokens** | 19,490 (14,984 in) | **15,770** (15,401 in) | **-19.1%** |
| **AI agent (detailed spec) — generated LOC** | 568 [561–686] | **45** [45–45] | **12.6× fewer** (-92.1%) |
| **AI agent (detailed spec) — TS errors (total / median)** | 16 / 4 | **0 / 0** | **0 compile errors** |
| **AI agent (detailed spec) — full pass (0 TS err & 13/13)** | 1 / 3 | **3 / 3** | **100% vs 33%** |
| **AI agent (detailed spec) — generation time** | 95.1 s | **12.0 s** | **7.9× faster** |

We also tried a shorter prompt, which describes the product in natural language and doesn't list the 12 UX rules of OmegaForm:

- **OmegaForm:** all 3 runs passed 13/13 checks with no TypeScript errors.
- **Manual Effect UI:** all 3 runs passed the 7 core checks but only 4 of the 6 UX checks. The agent put the error summary at the top of the form or outside it, and used native `disabled` on the button while the form was saving. Two of the 3 runs had TypeScript errors, 19 in total, so no run passed everything.
- **Size:** the manual version used **13.8× more output tokens** (5,350 vs 389) and **13.8× more LOC** (660 vs 48).
