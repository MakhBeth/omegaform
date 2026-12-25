import { Result, Schema, SchemaIssue } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactRow = Schema.Struct({
  key: Schema.Number,
  name: Schema.String,
  phone: Schema.String
})

const FormIssue = Schema.Struct({
  path: Schema.String,
  message: Schema.String
})

type FormIssue = typeof FormIssue.Type

const Model = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  tier: Schema.Literals(["Standard", "Priority"]),
  contacts: Schema.Array(ContactRow),
  nextContactKey: Schema.Number,
  payoutType: Schema.Literals(["Card", "Transfer"]),
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String,
  submitted: Schema.Boolean,
  saving: Schema.Boolean,
  serverIssues: Schema.Array(FormIssue),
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
  ChangedPayout: {
    value: Schema.Literals(["Card", "Transfer"])
  },
  ChangedContact: {
    key: Schema.Number,
    field: Schema.Literals(["name", "phone"]),
    value: Schema.String
  },
  AddedContact: {},
  RemovedContact: { key: Schema.Number },
  Submitted: {},
  Saved: { confirmation: Schema.String },
  Rejected: { issues: Schema.Array(FormIssue) }
})

const SummaryRef = Html.ref("SupplierErrorSummary", "div")
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()
const decodeSupplier = Schema.decodeUnknownResult(Supplier)

function validate(model: Model) {
  return decodeSupplier(
    {
      name: model.name,
      email: model.email,
      tier: model.tier,
      contacts: model.contacts.map(({ name, phone }) => ({ name, phone })),
      payout: model.payoutType === "Card"
        ? { _tag: "Card", holder: model.holder }
        : { _tag: "Transfer", iban: model.iban },
      notes: model.notes === "" ? null : model.notes
    },
    { errors: "all" }
  )
}

function normalizePath(path: unknown): string {
  const value = Array.isArray(path)
    ? path.map((part: unknown) => {
        if (typeof part === "object" && part !== null && "key" in part) {
          return String(part.key)
        }
        return String(part)
      }).join(".")
    : typeof path === "string" || typeof path === "number"
      ? String(path)
      : ""

  return value
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/\//g, ".")
    .replace(/^\.+/, "")
    .replace(/^supplier(?:\.|$)/, "")
}

function clientIssues(model: Model): ReadonlyArray<FormIssue> {
  const result = validate(model)
  if (Result.isSuccess(result)) return []

  return formatIssues(result.failure.issue).issues.map((issue) => {
    const path = normalizePath(issue.path)
    let message = issue.message

    if (path === "name" && model.name === "") {
      message = "Enter the supplier’s name."
    } else if (path === "email") {
      message = model.email === ""
        ? "Enter an email address."
        : "Enter a valid email address, such as ada@example.com."
    } else if (path === "contacts" && model.contacts.length === 0) {
      message = "Add at least one contact."
    } else if (/^contacts\.\d+\.name$/.test(path)) {
      message = "Enter the contact’s name."
    } else if (/^contacts\.\d+\.phone$/.test(path)) {
      message = "Enter the contact’s phone number."
    } else if (path === "payout.holder") {
      message = "Enter the cardholder’s name."
    } else if (path === "payout.iban") {
      message = "Enter an IBAN."
    }

    return { path, message }
  })
}

function rejectionIssues(errors: unknown): ReadonlyArray<FormIssue> {
  const issues: Array<FormIssue> = []

  function visit(value: unknown, path: string): void {
    if (typeof value === "string") {
      if (value.trim() !== "") {
        issues.push({ path: normalizePath(path), message: value })
      }
      return
    }

    if (Array.isArray(value)) {
      for (const item of value) visit(item, path)
      return
    }

    if (typeof value !== "object" || value === null) return

    const record = value as Readonly<Record<string, unknown>>
    const issuePath = normalizePath(record.path ?? record.field ?? path)

    if (typeof record.message === "string") {
      visit(record.message, issuePath)
      return
    }

    if (record.messages !== undefined) {
      visit(record.messages, issuePath)
      return
    }

    if (record.errors !== undefined) {
      visit(record.errors, issuePath)
      return
    }

    for (const [key, item] of Object.entries(record)) {
      if (key === "_tag" || key === "path" || key === "field") continue
      visit(item, path === "" ? key : `${path}.${key}`)
    }
  }

  visit(errors, "")

  return issues.length > 0
    ? issues
    : [{ path: "", message: "The supplier could not be saved. Please try again." }]
}

function edited(model: Model, changes: Partial<Model>): Model {
  if (model.saving) return model

  return {
    ...model,
    ...changes,
    serverIssues: [],
    confirmation: null
  }
}

function fieldId(path: string, model: Model): string | undefined {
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
      return `supplier-payout-${model.payoutType}`
    case "payout.holder":
      return model.payoutType === "Card" ? "supplier-holder" : undefined
    case "payout.iban":
      return model.payoutType === "Transfer" ? "supplier-iban" : undefined
  }

  const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
  if (match === null) return undefined

  const row = model.contacts[Number(match[1])]
  return row === undefined
    ? undefined
    : `supplier-contact-${row.key}-${match[2]}`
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
      const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
      return match === null
        ? ""
        : `Contact ${Number(match[1]) + 1} ${match[2]}`
    }
  }
}

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: (): Model => ({
    name: initialSupplier.name,
    email: "",
    tier: "Standard",
    contacts: initialSupplier.contacts.map((contact, key) => ({
      key,
      name: contact.name,
      phone: contact.phone
    })),
    nextContactKey: initialSupplier.contacts.length,
    payoutType: "Card",
    holder: "",
    iban: "",
    notes: "",
    submitted: false,
    saving: false,
    serverIssues: [],
    confirmation: null
  }),

  update: {
    ChangedText: ($, { field, value }) =>
      $.set(edited($.model, { [field]: value })),

    ChangedTier: ($, { value }) =>
      $.set(edited($.model, { tier: value })),

    ChangedPayout: ($, { value }) =>
      $.set(edited($.model, { payoutType: value })),

    ChangedContact: ($, { key, field, value }) =>
      $.set(edited($.model, {
        contacts: $.model.contacts.map((row) =>
          row.key === key ? { ...row, [field]: value } : row
        )
      })),

    AddedContact: ($) =>
      $.set(edited($.model, {
        contacts: [
          ...$.model.contacts,
          { key: $.model.nextContactKey, name: "", phone: "" }
        ],
        nextContactKey: $.model.nextContactKey + 1
      })),

    RemovedContact: ($, { key }) =>
      $.set(edited($.model, {
        contacts: $.model.contacts.filter((row) => row.key !== key)
      })),

    Submitted: ($) => {
      const model = $.model
      if (model.saving) return $.set(model)

      const next: Model = {
        ...model,
        submitted: true,
        serverIssues: [],
        confirmation: null
      }

      const result = validate(next)

      if (Result.isFailure(result)) {
        return $.set(next).run(
          HtmlCommand.focus(SummaryRef, () => Component.noop)
        )
      }

      return $.set({ ...next, saving: true }).run(
        Command.match(SaveSupplier.make({ supplier: result.success }), {
          onSuccess: (confirmation) => Message.Saved({ confirmation }),
          onFailure: ({ errors }) =>
            Message.Rejected({ issues: rejectionIssues(errors) })
        })
      )
    },

    Saved: ($, { confirmation }) =>
      $.set({
        ...$.model,
        submitted: false,
        saving: false,
        serverIssues: [],
        confirmation
      }),

    Rejected: ($, { issues }) =>
      $.set({
        ...$.model,
        saving: false,
        submitted: true,
        serverIssues: issues,
        confirmation: null
      }).run(
        HtmlCommand.focus(SummaryRef, () => Component.noop)
      )
  },

  view: (h, state) => {
    const issues = [
      ...(state.submitted ? clientIssues(state) : []),
      ...state.serverIssues
    ]

    const errorsFor = (path: string) =>
      issues.filter((issue) => issue.path === path)

    const accessibility = (path: string, id: string) => {
      const invalid = errorsFor(path).length > 0
      return {
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid ? `${id}-error` : undefined
      } as const
    }

    const errorMessages = (path: string, id: string) => {
      const errors = errorsFor(path)
      return errors.length === 0
        ? []
        : [
            h.div.attr("id", `${id}-error`).children(
              ...errors.map((error) => h.p.children(error.message))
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

      return h.div.children(
        h.label.attr("for", id).children(label),
        h.input.attrs({
          id,
          name: path,
          type: field === "email" ? "email" : "text",
          autocomplete,
          "aria-required": "true",
          ...accessibility(path, id)
        })
          .value(state[field])
          .disabled(state.saving)
          .on("input", ({ value }) => Message.ChangedText({ field, value })),
        ...errorMessages(path, id)
      )
    }

    const contactField = (
      row: typeof ContactRow.Type,
      index: number,
      field: "name" | "phone"
    ) => {
      const path = `contacts.${index}.${field}`
      const id = `supplier-contact-${row.key}-${field}`

      return h.div.children(
        h.label.attr("for", id).children(
          field === "name" ? "Contact name" : "Phone number"
        ),
        h.input.attrs({
          id,
          name: path,
          type: field === "phone" ? "tel" : "text",
          autocomplete: `section-contact${row.key} ${field === "phone" ? "tel" : "name"}`,
          "aria-required": "true",
          ...accessibility(path, id)
        })
          .value(row[field])
          .disabled(state.saving)
          .on("input", ({ value }) =>
            Message.ChangedContact({ key: row.key, field, value })
          ),
        ...errorMessages(path, id)
      )
    }

    const payoutErrors = [
      ...errorsFor("payout"),
      ...errorsFor("payout._tag")
    ]

    return h.main.children(
      h.h1.children("Supplier details"),
      h.p.children("All fields are required unless marked optional."),

      h.div.ref(SummaryRef).attrs({
        id: "supplier-error-summary",
        tabindex: "-1",
        role: issues.length > 0 ? "alert" : undefined,
        "aria-labelledby": issues.length > 0
          ? "supplier-error-heading"
          : undefined
      }).children(
        ...(issues.length === 0
          ? []
          : [
              h.h2.attr("id", "supplier-error-heading").children(
                state.serverIssues.length > 0
                  ? "The supplier could not be saved"
                  : "Please correct the following errors"
              ),
              h.ul.children(
                ...issues.map((issue) => {
                  const id = fieldId(issue.path, state)
                  const label = fieldLabel(issue.path)
                  const text = label === ""
                    ? issue.message
                    : `${label}: ${issue.message}`

                  return h.li.children(
                    id === undefined
                      ? text
                      : h.a.attr("href", `#${id}`).children(text)
                  )
                })
              )
            ])
      ),

      h.form
        .attr("novalidate", "")
        .attr("aria-busy", state.saving ? "true" : "false")
        .on("submit", Message.Submitted(), { preventDefault: true })
        .children(
          h.fieldset.children(
            h.legend.children("Supplier information"),
            textField("name", "Supplier name", "name", "organization"),
            textField("email", "Email address", "email", "email"),

            h.fieldset.children(
              h.legend.children("Tier"),
              ...(["Standard", "Priority"] as const).map((value) => {
                const id = `supplier-tier-${value}`

                return h.div.children(
                  h.input.attrs({
                    id,
                    type: "radio",
                    name: "tier",
                    value,
                    ...accessibility("tier", "supplier-tier")
                  })
                    .checked(state.tier === value)
                    .disabled(state.saving)
                    .on("change", Message.ChangedTier({ value })),
                  h.label.attr("for", id).children(value)
                )
              }),
              ...errorMessages("tier", "supplier-tier")
            )
          ),

          h.fieldset.children(
            h.legend.children("Contacts"),
            h.p.children("Add at least one contact."),
            ...state.contacts.map((row, index) =>
              h.fieldset.key(String(row.key)).children(
                h.legend.children(`Contact ${index + 1}`),
                contactField(row, index, "name"),
                contactField(row, index, "phone"),
                h.button.attrs({
                  type: "button",
                  "aria-label": `Remove contact ${index + 1}`
                })
                  .disabled(state.saving)
                  .on("click", Message.RemovedContact({ key: row.key }))
                  .children("Remove contact")
              )
            ),
            ...errorMessages("contacts", "supplier-contacts"),
            h.button.attrs({
              id: "supplier-add-contact",
              type: "button",
              "aria-describedby": errorsFor("contacts").length > 0
                ? "supplier-contacts-error"
                : undefined
            })
              .disabled(state.saving)
              .on("click", Message.AddedContact())
              .children("Add contact")
          ),

          h.fieldset.children(
            h.legend.children("Payout method"),
            ...(["Card", "Transfer"] as const).map((value) => {
              const id = `supplier-payout-${value}`

              return h.div.children(
                h.input.attrs({
                  id,
                  type: "radio",
                  name: "payout._tag",
                  value,
                  "aria-invalid": payoutErrors.length > 0 ? "true" : undefined,
                  "aria-describedby": payoutErrors.length > 0
                    ? "supplier-payout-error"
                    : undefined
                })
                  .checked(state.payoutType === value)
                  .disabled(state.saving)
                  .on("change", Message.ChangedPayout({ value })),
                h.label.attr("for", id).children(value)
              )
            }),
            ...(payoutErrors.length === 0
              ? []
              : [
                  h.div.attr("id", "supplier-payout-error").children(
                    ...payoutErrors.map((issue) => h.p.children(issue.message))
                  )
                ]),
            state.payoutType === "Card"
              ? textField("holder", "Cardholder name", "payout.holder", "cc-name")
              : textField("iban", "IBAN", "payout.iban", "off")
          ),

          h.div.children(
            h.label.attr("for", "supplier-notes").children("Notes (optional)"),
            h.textarea.attrs({
              id: "supplier-notes",
              name: "notes",
              rows: "4",
              ...accessibility("notes", "supplier-notes")
            })
              .value(state.notes)
              .disabled(state.saving)
              .on("input", ({ value }) =>
                Message.ChangedText({ field: "notes", value })
              ),
            ...errorMessages("notes", "supplier-notes")
          ),

          h.button.attrs({
            type: "submit",
            "aria-disabled": state.saving ? "true" : undefined
          })
            .disabled(state.saving)
            .children(state.saving ? "Saving…" : "Save supplier")
        ),

      h.div.attrs({
        role: "status",
        "aria-live": "polite",
        "aria-atomic": "true"
      }).children(
        state.saving ? "Saving supplier…" : (state.confirmation ?? "")
      )
    )
  }
})
