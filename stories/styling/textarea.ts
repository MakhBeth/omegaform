import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import "./textarea.css"

const Contact = Schema.Struct({
  subject: Schema.NonEmptyString,
  message: Schema.NonEmptyString,
  notes: Schema.NullOr(Schema.String)
})

const form = OmegaForm.init()

const ContactForm = form.make("ContactForm", Contact)

export const ContactPage = Html.component({ name: "ContactPage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ContactForm.Form(h, {
      view: ({ root, submit }) =>
        root(h.form).children(
          ContactForm.Input(h, "subject"),
          ContactForm.Input(h, "message", {
            kind: "textarea",
            hint: "It grows while you write",
            attrs: { class: "growing" }
          }),
          ContactForm.Input(h, "notes", { kind: "textarea", hint: "The default look, with three rows", attrs: { rows: "3" } }),
          ContactForm.Errors(h),
          submit(h.button).children("Send")
        )
    })
})
