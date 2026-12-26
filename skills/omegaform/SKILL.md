---
name: omegaform
description: Use when writing, changing or reviewing a form built with @omega-effect/form (OmegaForm) on Effect UI, including saving, server errors, multi-step forms, file uploads, translations and custom inputs.
---

# OmegaForm

An Effect Schema becomes an accessible form. Start from this file: it is complete, and you don't need to read `node_modules`. Then run `tsc` and `oxlint`, which find wrong paths and missing parts.

```ts
import { OmegaForm } from "@omega-effect/form"
import { Effect, Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  plan: Schema.Literals(["Free", "Pro"]), // radio buttons
  note: Schema.NullOr(Schema.String) // "(optional)" in the label
})

const refuse = (path: string, message: string) => new OmegaForm.Rejected({ errors: [{ path, message }] })

class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.Void,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(({ signup }) =>
    Effect.tryPromise((signal) =>
      fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signup),
        signal
      })
    ).pipe(
      Effect.timeout("20 seconds"),
      Effect.mapError(() => refuse("", "We couldn't reach the server. Try again")),
      Effect.flatMap(({ ok, status }) =>
        ok
          ? Effect.void
          : Effect.fail(status === 409 ? refuse("email", "This email has an account") : refuse("", "Try again later"))
      )
    )
  )
}

const SignupForm = OmegaForm.init().make("SignupForm", Signup, { save: (signup) => SaveSignup.make({ signup }) })

const Message = UiSchema.TaggedEnum({ Attempted: {}, SignedUp: {} })

const Page = Html.component({ name: "SignupPage", model: Schema.Boolean, message: Message }).make({
  init: () => false,
  update: { Attempted: () => false, SignedUp: () => true },
  view: (h, done) =>
    SignupForm.Form(h, {
      props: { initial: { plan: "Free" } },
      onEmit: { Submitted: () => Message.SignedUp() },
      view: ({ root, submit }) =>
        root(h.form).on("submit", Message.Attempted()).children(
          SignupForm.Input(h, "name", { attrs: { autocomplete: "name" } }),
          SignupForm.Input(h, "email", { hint: "We send the receipt here" }),
          SignupForm.AutoGen(h, { pick: ["plan", "note"] }), // without `pick`, every field
          SignupForm.Errors(h),
          submit(h.button).children("Sign up"),
          SignupForm.Status(h),
          h.p.attr("role", "status").children(done ? "Welcome!" : null) // on the page also when empty
        )
    })
})

export const SignupPage = Component.provide(Page, SaveSignup.layer)
```

## What the tools can't check

- **Sending goes in `save`**, not in the page: the form then disables the fields, says "Saving…" and shows the errors. `save` always ends, in a success or a `Rejected`, so every request has a timeout. The path `""` is an error on the whole form.
- **Other values from outside** (another record, a new version): change `key` on `Form`, as in `key: user.id`. A new `initial` alone does nothing.
- **People who can't edit** see the values as text, in a `dl`, not a disabled form.
- **Buttons:** no reset or clear on a regular form.
- **Yes or no:** something to turn on ("Send me the newsletter") is a `Schema.Boolean`, a checkbox. A question ("Do you have allergies?") is `Schema.Literals([true, false])`, two radio buttons: an unticked checkbox would answer "No" for people. Never a toggle switch.
- **Steps:** one `make` for each step, without `save`. The page keeps the answers and passes them back as `initial`, which takes encoded values: when the schema transforms, as from `"42"` to `42`, encode them first. The last step is always a review: a form on the whole schema, with `save`, that draws every answer as text (secrets masked), an "Edit" button for each step, `Errors`, `submit` and `Status`, and no `Input`. Only the review sends.
- **Files:** `Schema.File`, with the type and the size in a `check` that says how to fix them. The input has no `accept`: it hides files from people without saying why. `hint` says what is allowed before they choose. There is no built-in input, so register this one:

```ts
const form = OmegaForm.init({
  inputs: {
    file: OmegaForm.renderer<File>((h, f) =>
      f.wrap(h.div(
        f.control(h.input.attr("type", "file"))
          .on("change", ({ files }) => files[0] ? f.change(files[0]) : f.clear()),
        f.value ? h.p(f.value.name) : null
      ))
    )
  }
})

const CvForm = form.make("CvForm", Schema.Struct({
  cv: Schema.File.check(
    Schema.makeFilter((file) => file.type === "application/pdf" || "Choose a PDF"),
    Schema.makeFilter((file) => file.size <= 5 * 1024 * 1024 || "Choose a file up to 5 MB")
  )
}))

// In the view: CvForm.Input(h, "cv", { kind: "file", hint: "PDF, up to 5 MB" })
```

- **Custom inputs** follow the same shape: `f.wrap` draws label, hint and errors, `f.control` goes on the element that takes the focus, `f.change` writes the value. For a number people type, send unfinished text such as `-` with `f.pendingNumber(text)`.
- **Languages:** `init({ trans })` takes an object of messages (`{ "form.saving": "Salvataggio…" }`) or the function of an i18n library, `(key, params) => string | undefined`. If the language changes while the page is open, pass `trans` in the `props` of `Form`. Labels are `<namespace>.fields.<path>`, with `i18nNamespace` in `make` and no row numbers: `people.0.city` is `signup.fields.people.city`.

Lists, unions, styling and every option: https://makhbeth.github.io/omegaform/
