import { Match, Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as Feedback from "../../src/Feedback.ts"
import * as Field from "../../src/Field.ts"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"
import * as Messages from "../../src/Messages.ts"
import * as Rows from "../../src/Rows.ts"
import { Stars } from "../customization/stars.ts"
import { initial, SaveSupplier, Supplier } from "./supplier-data.ts"

const SupplierForm = Form.make("SupplierForm", Supplier).pipe(
  Form.withMessages(Messages.english),
  Form.withoutUnfilledRows(["contacts"]),
  Form.withSave((supplier) => SaveSupplier.make({ supplier }))
)

const text = Input.text(SupplierForm)

const rating = Input.make<number>((h, field) =>
  field.wrap(
    Stars(h, {
      props: { value: field.value ?? 0, attrs: field.attrs, labelId: field.labelId },
      onEmit: { Rated: ({ value }) => field.change(value) }
    })
  )
)

const Message = UiSchema.TaggedEnum({ Saved: { summary: Schema.String } })

const Page = Html.component({ name: "SupplierPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { summary }) => summary,
  view: (h, saved) =>
    SupplierForm(h, {
      props: { initial },
      onEmit: { Submitted: ({ value }) => Message.Saved({ summary: value }) },
      view: (form) => {
        const { root, submit } = form
        const contacts = Rows.make(form, "contacts")
        return root(h.form).children(
          text("name"),
          Input.radio(form, "tier"),
          rating(form, "score"),
          contacts.rows.map((contact) =>
            contact.root(h.fieldset).children(
              contact.title(h.legend).children(`Contact ${contact.index + 1}`),
              text(`${contact.path}.name`),
              text(`${contact.path}.phone`),
              contact.remove(h.button).children("Remove")
            )
          ),
          contacts.error(h.p),
          contacts.add(h.button).children("Add another"),
          Input.branch(form, "payout"),
          Match.value(Field.tag(form, "payout")).pipe(
            Match.tag("Card", () => text("payout.holder")),
            Match.tag("Transfer", () => text("payout.iban")),
            Match.when(null, () => null),
            Match.exhaustive
          ),
          Input.textarea(form, "notes"),
          Feedback.errors(form),
          submit(h.button).children("Save"),
          Feedback.status(form),
          h.p.attr("role", "status").children(saved === "" ? null : `Saved: ${saved}`)
        )
      }
    })
})

export const SupplierPage = Component.provide(Page, SaveSupplier.layer)
