import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const form = OmegaForm.extend({
  // Replaces what `Errors` draws in every form made here.
  errors: (h, { entries, focus, general }) =>
    h.div(
      h.p(entries.length === 1 ? "1 field to fix" : `${entries.length} fields to fix`),
      general.map((message) => h.p.key(message).children(message)),
      h.ol(entries.map(({ id, label, message, path }) =>
        h.li.key(path).children(
          // Without an id, the field isn't on the page and there is nothing to link to.
          id === undefined
            ? label
            : h.a.attr("href", `#${id}`).on("click", focus(id), { preventDefault: true }).children(label),
          `: ${message}`
        )
      ))
    )
})

const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  message: Schema.String.check(Schema.isMinLength(10))
})

const ContactForm = form.make("ContactForm", Contact)

const Message = UiSchema.TaggedEnum({ Sent: { name: Schema.String } })

export const ContactPage = Html.component({ name: "ContactPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { name }) => name,
  view: (h, sent) =>
    ContactForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Sent({ name: value.name }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          ContactForm.Input(h, "name"),
          ContactForm.Input(h, "message", { kind: "textarea", hint: "At least 10 characters" }),
          ContactForm.Errors(h),
          submit(h.button).children("Send"),
          sent === "" ? null : h.p(`Sent by ${sent}`)
        )
    })
})
