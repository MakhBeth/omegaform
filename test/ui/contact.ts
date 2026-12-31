import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Initial } from "../../src/core/shape.ts"
import { OmegaForm as Today } from "../../src/index.ts"

export const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  plan: Schema.Literals(["Free", "Pro"]),
  size: Schema.Literals(["S", "M"]),
  topics: Schema.Array(Schema.Literals(["Billing", "Bugs"])),
  news: Schema.Boolean,
  guests: Schema.Finite,
  born: Schema.DateFromString,
  notes: Schema.String,
  password: Schema.Redacted(Schema.String.check(Schema.isMinLength(8)))
})

const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String } })

/** The page with today's form, or with the small one. */
export const contactWith = (OmegaForm: typeof Today) => {
  const ContactForm = OmegaForm.init().make("ContactForm", Contact)

  const ContactPage = Html.component({
    name: "ContactPage",
    props: Schema.Struct({
      initial: Schema.optional(Schema.declare((_): _ is Initial<typeof Contact.Encoded> => true)),
      from: Schema.optional(Schema.declare((_): _ is Today.Posted => true))
    }),
    model: Schema.String,
    message: Message
  }).make({
    init: () => "",
    update: (_, { text }) => text,
    view: (h, sent) =>
      ContactForm.Form(h, {
        props: h.props,
        onEmit: {
          Submitted: ({ value: { name, news, plan, size, topics } }) =>
            Message.Sent({ text: [name, plan, size, ...topics, news].join(" ") })
        },
        view: ({ isDirty, reset, root, submit }) =>
          root(h.form.attr("action", "/contact")).children(
            h.input.attrs({ type: "hidden", name: "token", value: "abc" }),
            ContactForm.Input(h, "name"),
            ContactForm.Input(h, "plan"),
            ContactForm.Input(h, "size", { kind: "select" }),
            ContactForm.Input(h, "topics"),
            ContactForm.Input(h, "news"),
            ContactForm.Input(h, "guests"),
            ContactForm.Input(h, "born"),
            ContactForm.Input(h, "notes", { kind: "textarea" }),
            ContactForm.Input(h, "password", { kind: "password" }),
            ContactForm.Errors(h),
            submit(h.button).children("Send"),
            reset(h.button).children("Reset"),
            h.output(`${isDirty} ${sent}`)
          )
      })
  })
  return { ContactForm, ContactPage }
}

export const { ContactForm, ContactPage } = contactWith(Today)
