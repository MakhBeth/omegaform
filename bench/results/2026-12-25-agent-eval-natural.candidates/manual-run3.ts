import { Result, Schema, SchemaIssue } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactDraft = Schema.Struct({
  key: Schema.Number,
  name: Schema.String,
  phone: Schema.String
})

const Draft = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  tier: Schema.Literals(["Standard", "Priority"]),
  contacts: Schema.Array(ContactDraft),
  method: Schema.Literals(["Card", "Transfer"]),
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String
})

type Draft = typeof Draft.Type

const Problem = Schema.Struct({
  path: Schema.String,
  message: Schema.String
})

type Problem = typeof Problem.Type

const Model = Schema.Struct({
  draft: Draft,
  nextKey: Schema.Number,
  submitted: Schema.Boolean,
  saving: Schema.Boolean,
  rejections: Schema.Array(Problem),
  confirmation: Schema.NullOr(Schema.String)
})

type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
  ChangedText: {
    field: Schema.Literals(["name", "email", "holder", "iban", "notes"]),
    value: Schema.String
  },
  ChangedTier: {
    value: Schema.Literals(["Standard", "Priority"])
  },
  ChangedMethod: {
    value: Schema.Literals(["Card", "Transfer"])
  },
  ChangedContact: {
    key: Schema.Number,
    field: Schema.Literals(["name", "phone"]),
    value: Schema.String
  },
  AddedContact: {},
  RemovedContact: {
    key: Schema.Number
  },
  Submitted: {},
  Saved: {
    confirmation: Schema.String
  },
  Rejected: {
    errors: Schema.Array(Problem)
  }
})

const SummaryRef = Html.ref("SupplierErrorSummary", "div")
const decodeSupplier = Schema.decodeUnknownResult(Supplier)
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

function initialModel(): Model {
  return {
    draft: {
      name: initialSupplier.name,
      email: "",
      tier: "Standard",
      contacts: initialSupplier.contacts.map((contact, key) => ({
        key,
        name: contact.name,
        phone: contact.phone
      })),
      method: "Card",
      holder: "",
      iban: "",
      notes: ""
    },
    nextKey: initialSupplier.contacts.length,
    submitted: false,
    saving: false,
    rejections: [],
    confirmation: null
  }
}

function currentModel(context: object): Model {
  if ("model" in context) {
    return context.model as Model
  }
  if ("state" in context) {
    return context.state as Model
  }
  if ("get" in context && typeof context.get === "function") {
    return context.get() as Model
  }
  return context as Model
}

function edited(model: Model, changes: Partial<Draft>): Model {
  if (model.saving) {
    return model
  }

  return {
    ...model,
    draft: { ...model.draft, ...changes },
    rejections: [],
    confirmation: null
  }
}

function validate(draft: Draft) {
  return decodeSupplier(
    {
      name: draft.name,
      email: draft.email,
      tier: draft.tier,
      contacts: draft.contacts.map(({ name, phone }) => ({ name, phone })),
      payout: draft.method === "Card"
        ? { _tag: "Card", holder: draft.holder }
        : { _tag: "Transfer", iban: draft.iban },
      notes: draft.notes === "" ? null : draft.notes
    },
    { errors: "all" }
  )
}

function pathString(path: unknown): string {
  if (Array.isArray(path)) {
    return path.map((segment: unknown) => {
      if (
        typeof segment === "object" &&
        segment !== null &&
        "key" in segment
      ) {
        return String(segment.key)
      }
      return String(segment)
    }).join(".").replace(/^supplier\.?/, "")
  }

  if (typeof path !== "string") {
    return ""
  }

  return path
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/\//g, ".")
    .replace(/^\./, "")
    .replace(/^supplier\.?/, "")
}

function rejectionProblems(errors: unknown): ReadonlyArray<Problem> {
  const problems: Array<Problem> = []

  function collect(value: unknown, path: string): void {
    if (typeof value === "string") {
      if (value.trim() !== "") {
        problems.push({ path, message: value })
      }
      return
    }

    if (Array.isArray(value)) {
      for (const entry of value) {
        collect(entry, path)
      }
      return
    }

    if (typeof value !== "object" || value === null) {
      return
    }

    const fieldPath = "path" in value
      ? pathString(value.path)
      : "field" in value
      ? pathString(value.field)
      : path

    if ("message" in value) {
      collect(value.message, fieldPath)
      return
    }

    if ("messages" in value) {
      collect(value.messages, fieldPath)
      return
    }

    if ("errors" in value) {
      collect(value.errors, fieldPath)
      return
    }

    for (const [key, entry] of Object.entries(value)) {
      if (key !== "_tag" && key !== "path" && key !== "field") {
        collect(entry, pathString(path === "" ? key : `${path}.${key}`))
      }
    }
  }

  collect(errors, "")

  return problems.length > 0
    ? problems
    : [{ path: "", message: "The supplier could not be saved. Please try again." }]
}

function validationMessage(path: string, message: string): string {
  switch (path) {
    case "name":
      return "Enter the supplier's name."
    case "email":
      return "Enter a valid email address."
    case "tier":
      return "Choose a supplier tier."
    case "contacts":
      return "Add at least one contact."
    case "payout.holder":
      return "Enter the cardholder's name."
    case "payout.iban":
      return "Enter an IBAN."
    default:
      if (/^contacts\.\d+\.name$/.test(path)) {
        return "Enter the contact's name."
      }
      if (/^contacts\.\d+\.phone$/.test(path)) {
        return "Enter the contact's phone number."
      }
      return message
  }
}

function clientProblems(draft: Draft): ReadonlyArray<Problem> {
  const result = validate(draft)

  if (Result.isSuccess(result)) {
    return []
  }

  return formatIssues(result.failure.issue).issues.map((issue) => {
    const path = pathString(issue.path)
    return {
      path,
      message: validationMessage(path, issue.message)
    }
  })
}

function fieldId(path: string, draft: Draft): string | undefined {
  switch (path) {
    case "name":
    case "email":
    case "notes":
      return `supplier-${path}`
    case "tier":
      return "supplier-tier-Standard"
    case "contacts":
      return "supplier-add-contact"
    case "payout":
    case "payout._tag":
      return `supplier-method-${draft.method}`
    case "payout.holder":
      return draft.method === "Card" ? "supplier-holder" : undefined
    case "payout.iban":
      return draft.method === "Transfer" ? "supplier-iban" : undefined
    default: {
      const match = /^contacts\.(\d+)(?:\.(name|phone))?$/.exec(path)
      if (match === null) {
        return undefined
      }

      const contact = draft.contacts[Number(match[1])]
      return contact === undefined
        ? undefined
        : `supplier-contact-${contact.key}-${match[2] ?? "name"}`
    }
  }
}

function fieldLabel(path: string): string {
  switch (path) {
    case "name":
      return "Supplier name"
    case "email":
      return "Email"
    case "tier":
      return "Tier"
    case "contacts":
      return "Contacts"
    case "payout":
    case "payout._tag":
      return "Payout method"
    case "payout.holder":
      return "Cardholder name"
    case "payout.iban":
      return "IBAN"
    case "notes":
      return "Notes"
    default: {
      const match = /^contacts\.(\d+)(?:\.(name|phone))?$/.exec(path)
      if (match === null) {
        return ""
      }

      const number = Number(match[1]) + 1
      const field = match[2] === "phone" ? "phone" : "name"
      return `Contact ${number} ${field}`
    }
  }
}

const fieldStyle = "display:grid;gap:0.375rem;margin-block:1rem"
const groupStyle =
  "min-inline-size:0;border:1px solid #cbd5e1;border-radius:0.625rem;padding:1rem;margin:0 0 1.25rem"
const inputStyle =
  "box-sizing:border-box;width:100%;padding:0.65rem 0.75rem;border:1px solid #64748b;border-radius:0.375rem;font:inherit"
const errorStyle = "color:#a11616;margin:0;font-size:0.9375rem"
const buttonStyle =
  "padding:0.625rem 1rem;border:1px solid #64748b;border-radius:0.375rem;background:#fff;color:#172033;font:inherit;cursor:pointer"

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: () => initialModel(),

  update: {
    ChangedText: ($, { field, value }) =>
      $.set(edited(currentModel($), { [field]: value })),

    ChangedTier: ($, { value }) =>
      $.set(edited(currentModel($), { tier: value })),

    ChangedMethod: ($, { value }) =>
      $.set(edited(currentModel($), { method: value })),

    ChangedContact: ($, { key, field, value }) => {
      const model = currentModel($)

      return $.set(edited(model, {
        contacts: model.draft.contacts.map((contact) =>
          contact.key === key ? { ...contact, [field]: value } : contact
        )
      }))
    },

    AddedContact: ($) => {
      const model = currentModel($)

      if (model.saving) {
        return $.set(model)
      }

      return $.set({
        ...edited(model, {
          contacts: [
            ...model.draft.contacts,
            { key: model.nextKey, name: "", phone: "" }
          ]
        }),
        nextKey: model.nextKey + 1
      })
    },

    RemovedContact: ($, { key }) => {
      const model = currentModel($)

      return $.set(edited(model, {
        contacts: model.draft.contacts.filter((contact) => contact.key !== key)
      }))
    },

    Submitted: ($) => {
      const model = currentModel($)

      if (model.saving) {
        return $.set(model)
      }

      const result = validate(model.draft)
      const next: Model = {
        ...model,
        submitted: true,
        rejections: [],
        confirmation: null
      }

      if (Result.isFailure(result)) {
        return $.set(next).run(
          HtmlCommand.focus(SummaryRef, () => Component.noop)
        )
      }

      return $.set({ ...next, saving: true }).run(
        Command.match(SaveSupplier.make({ supplier: result.success }), {
          onSuccess: (confirmation) => Message.Saved({ confirmation }),
          onFailure: ({ errors }) =>
            Message.Rejected({ errors: rejectionProblems(errors) })
        })
      )
    },

    Saved: ($, { confirmation }) =>
      $.set({
        ...currentModel($),
        saving: false,
        submitted: false,
        rejections: [],
        confirmation
      }),

    Rejected: ($, { errors }) =>
      $.set({
        ...currentModel($),
        saving: false,
        submitted: true,
        rejections: errors,
        confirmation: null
      }).run(
        HtmlCommand.focus(SummaryRef, () => Component.noop)
      )
  },

  view: (h, state) => {
    const { draft, saving } = state
    const problems = [
      ...(state.submitted ? clientProblems(draft) : []),
      ...state.rejections
    ]

    const errorsFor = (path: string) =>
      problems.filter((problem) => problem.path === path)

    const accessibility = (path: string, id: string) => {
      const invalid = errorsFor(path).length > 0

      return {
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid ? `${id}-error` : undefined
      }
    }

    const errorMessages = (path: string, id: string) => {
      const errors = errorsFor(path)

      return errors.length === 0
        ? []
        : [
            h.div.attr("id", `${id}-error`).children(
              ...errors.map(({ message }) =>
                h.p.attr("style", errorStyle).children(message)
              )
            )
          ]
    }

    const textField = (
      field: "name" | "email" | "holder" | "iban",
      label: string,
      path: string,
      autocomplete: string
    ) => {
      const id = `supplier-${field}`

      return h.div.attr("style", fieldStyle).children(
        h.label.attr("for", id).children(label),
        h.input.attrs({
          id,
          name: path,
          type: field === "email" ? "email" : "text",
          autocomplete,
          required: "",
          style: inputStyle,
          ...accessibility(path, id)
        })
          .value(draft[field])
          .disabled(saving)
          .on("input", ({ value }) => Message.ChangedText({ field, value })),
        ...errorMessages(path, id)
      )
    }

    const contactField = (
      contact: typeof ContactDraft.Type,
      index: number,
      field: "name" | "phone"
    ) => {
      const id = `supplier-contact-${contact.key}-${field}`
      const path = `contacts.${index}.${field}`

      return h.div.attr("style", fieldStyle).children(
        h.label.attr("for", id).children(
          field === "name" ? "Contact name" : "Phone number"
        ),
        h.input.attrs({
          id,
          name: path,
          type: field === "phone" ? "tel" : "text",
          autocomplete: `section-contact${contact.key} ${
            field === "phone" ? "tel" : "name"
          }`,
          required: "",
          style: inputStyle,
          ...accessibility(path, id)
        })
          .value(contact[field])
          .disabled(saving)
          .on("input", ({ value }) =>
            Message.ChangedContact({ key: contact.key, field, value })
          ),
        ...errorMessages(path, id)
      )
    }

    return h.main.attr(
      "style",
      "max-width:42rem;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;line-height:1.5;color:#172033"
    ).children(
      h.h1.children("Supplier details"),
      h.p.children("All fields are required except notes."),

      h.div.attrs({
        role: "status",
        "aria-live": "polite",
        "aria-atomic": "true"
      }).children(
        ...(saving
          ? [h.p.children("Saving supplier…")]
          : state.confirmation !== null
          ? [
              h.p.attr(
                "style",
                "padding:1rem;border:1px solid #15803d;border-radius:0.5rem;background:#f0fdf4;color:#166534"
              ).children(state.confirmation)
            ]
          : [])
      ),

      h.form
        .attr("novalidate", "")
        .attr("aria-busy", saving ? "true" : "false")
        .on("submit", Message.Submitted(), { preventDefault: true })
        .children(
          ...(problems.length === 0
            ? []
            : [
                h.div.ref(SummaryRef).attrs({
                  tabindex: "-1",
                  role: "alert",
                  "aria-labelledby": "supplier-errors-title",
                  style:
                    "padding:1rem;margin-bottom:1.25rem;border:2px solid #b91c1c;border-radius:0.5rem;background:#fef2f2;color:#991b1b"
                }).children(
                  h.h2.attr("id", "supplier-errors-title").children(
                    state.rejections.length > 0
                      ? "The supplier could not be saved"
                      : "Check the following fields"
                  ),
                  h.ul.children(
                    ...problems.map(({ path, message }) => {
                      const id = fieldId(path, draft)
                      const label = fieldLabel(path)
                      const description = label === ""
                        ? message
                        : `${label}: ${message}`

                      return h.li.children(
                        id === undefined
                          ? description
                          : h.a.attr("href", `#${id}`).children(description)
                      )
                    })
                  )
                )
              ]),

          h.fieldset.attr("style", groupStyle).children(
            h.legend.children("Supplier information"),
            textField("name", "Supplier name", "name", "organization"),
            textField("email", "Email address", "email", "email"),

            h.fieldset.attrs({
              style: "border:0;padding:0;margin:1rem 0",
              ...accessibility("tier", "supplier-tier")
            }).children(
              h.legend.children("Tier"),
              ...(["Standard", "Priority"] as const).map((value) => {
                const id = `supplier-tier-${value}`

                return h.label.attrs({
                  for: id,
                  style: "display:inline-flex;align-items:center;gap:0.375rem;margin-right:1.25rem"
                }).children(
                  h.input.attrs({
                    id,
                    type: "radio",
                    name: "tier",
                    value,
                    required: ""
                  })
                    .checked(draft.tier === value)
                    .disabled(saving)
                    .on("change", Message.ChangedTier({ value })),
                  value
                )
              }),
              ...errorMessages("tier", "supplier-tier")
            )
          ),

          h.fieldset.attrs({
            style: groupStyle,
            ...accessibility("contacts", "supplier-contacts")
          }).children(
            h.legend.children("Contacts"),
            h.p.children("Provide at least one contact."),
            ...errorMessages("contacts", "supplier-contacts"),

            ...draft.contacts.map((contact, index) =>
              h.fieldset.key(String(contact.key)).attrs({
                style: groupStyle,
                ...accessibility(
                  `contacts.${index}`,
                  `supplier-contact-${contact.key}`
                )
              }).children(
                h.legend.children(`Contact ${index + 1}`),
                ...errorMessages(
                  `contacts.${index}`,
                  `supplier-contact-${contact.key}`
                ),
                contactField(contact, index, "name"),
                contactField(contact, index, "phone"),
                h.button.attrs({
                  type: "button",
                  "aria-label": `Remove contact ${index + 1}`,
                  style: buttonStyle
                })
                  .disabled(saving)
                  .on("click", Message.RemovedContact({ key: contact.key }))
                  .children("Remove contact")
              )
            ),

            h.button.attrs({
              id: "supplier-add-contact",
              type: "button",
              style: buttonStyle,
              ...accessibility("contacts", "supplier-contacts")
            })
              .disabled(saving)
              .on("click", Message.AddedContact())
              .children("Add contact")
          ),

          h.fieldset.attrs({
            style: groupStyle,
            ...accessibility("payout", "supplier-payout")
          }).children(
            h.legend.children("Payout"),
            ...errorMessages("payout", "supplier-payout"),

            h.fieldset.attrs({
              style: "border:0;padding:0;margin:0.5rem 0",
              ...accessibility("payout._tag", "supplier-method")
            }).children(
              h.legend.children("Payout method"),
              ...(["Card", "Transfer"] as const).map((value) => {
                const id = `supplier-method-${value}`

                return h.label.attrs({
                  for: id,
                  style: "display:inline-flex;align-items:center;gap:0.375rem;margin-right:1.25rem"
                }).children(
                  h.input.attrs({
                    id,
                    type: "radio",
                    name: "payout._tag",
                    value,
                    required: ""
                  })
                    .checked(draft.method === value)
                    .disabled(saving)
                    .on("change", Message.ChangedMethod({ value })),
                  value
                )
              }),
              ...errorMessages("payout._tag", "supplier-method")
            ),

            draft.method === "Card"
              ? textField("holder", "Cardholder name", "payout.holder", "cc-name")
              : textField("iban", "IBAN", "payout.iban", "off")
          ),

          h.div.attr("style", fieldStyle).children(
            h.label.attr("for", "supplier-notes").children("Notes (optional)"),
            h.textarea.attrs({
              id: "supplier-notes",
              name: "notes",
              rows: "4",
              style: `${inputStyle};resize:vertical`,
              ...accessibility("notes", "supplier-notes")
            })
              .value(draft.notes)
              .disabled(saving)
              .on("input", ({ value }) =>
                Message.ChangedText({ field: "notes", value })
              ),
            ...errorMessages("notes", "supplier-notes")
          ),

          h.button.attrs({
            type: "submit",
            "aria-disabled": saving ? "true" : undefined,
            style:
              "padding:0.75rem 1.5rem;border:0;border-radius:0.5rem;background:#1d4ed8;color:#fff;font:inherit;font-weight:600;cursor:pointer"
          })
            .disabled(saving)
            .children(saving ? "Saving…" : "Save supplier")
        )
    )
  }
})
