import { Result, Schema, SchemaIssue } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactRow = Schema.Struct({
  key: Schema.Number,
  name: Schema.String,
  phone: Schema.String
})

const Issue = Schema.Struct({
  path: Schema.String,
  message: Schema.String
})

const Model = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  tier: Schema.Literals(["", "Standard", "Priority"]),
  contacts: Schema.Array(ContactRow),
  nextKey: Schema.Number,
  payout: Schema.Literals(["", "Card", "Transfer"]),
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String,
  issues: Schema.Array(Issue),
  submitted: Schema.Boolean,
  saving: Schema.Boolean,
  confirmation: Schema.NullOr(Schema.String)
})

type State = typeof Model.Type
type FormIssue = typeof Issue.Type

const Message = UiSchema.TaggedEnum({
  ChangedName: { value: Schema.String },
  ChangedEmail: { value: Schema.String },
  ChoseTier: { value: Schema.Literals(["Standard", "Priority"]) },
  AddedContact: {},
  RemovedContact: { key: Schema.Number },
  ChangedContact: {
    key: Schema.Number,
    field: Schema.Literals(["name", "phone"]),
    value: Schema.String
  },
  ChosePayout: { value: Schema.Literals(["Card", "Transfer"]) },
  ChangedHolder: { value: Schema.String },
  ChangedIban: { value: Schema.String },
  ChangedNotes: { value: Schema.String },
  Submitted: {},
  Saved: { confirmation: Schema.String },
  Refused: { issues: Schema.Array(Issue) }
})

const SummaryRef = Html.ref("SupplierErrorSummary", "div")
const decodeSupplier = Schema.decodeUnknownResult(Supplier)
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

const initialState = (): State => ({
  name: initialSupplier.name,
  email: "",
  tier: "",
  contacts: initialSupplier.contacts.map((contact, key) => ({
    key,
    name: contact.name,
    phone: contact.phone
  })),
  nextKey: initialSupplier.contacts.length,
  payout: "",
  holder: "",
  iban: "",
  notes: "",
  issues: [],
  submitted: false,
  saving: false,
  confirmation: null
})

function current(context: unknown): State {
  const update = context as {
    readonly model?: State
    readonly state?: State
    readonly current?: State
  }
  return update.model ?? update.state ?? update.current ?? (context as State)
}

function candidate(state: State) {
  return {
    name: state.name,
    email: state.email,
    tier: state.tier,
    contacts: state.contacts.map(({ name, phone }) => ({ name, phone })),
    payout: state.payout === "Card"
      ? { _tag: "Card", holder: state.holder }
      : state.payout === "Transfer"
      ? { _tag: "Transfer", iban: state.iban }
      : { _tag: "" },
    notes: state.notes === "" ? null : state.notes
  }
}

function normalizePath(path: unknown): string {
  if (Array.isArray(path)) {
    return path.map((part: unknown) => {
      if (typeof part === "object" && part !== null && "key" in part) {
        return String(part.key)
      }
      return String(part)
    }).join(".")
  }

  if (typeof path !== "string") return ""

  return path
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/\//g, ".")
    .replace(/^\.+/, "")
    .replace(/^supplier\./, "")
}

function fieldLabel(path: string): string {
  const contact = /^contacts\.(\d+)\.(name|phone)$/.exec(path)

  if (contact !== null) {
    return `Contact ${Number(contact[1]) + 1} ${contact[2] === "name" ? "name" : "phone"}`
  }

  switch (path) {
    case "name":
      return "Supplier name"
    case "email":
      return "Email"
    case "tier":
      return "Supplier tier"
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
    default:
      return "Supplier"
  }
}

function validationMessage(path: string, fallback: string): string {
  switch (path) {
    case "name":
      return "Enter the supplier name."
    case "email":
      return "Enter a valid email address."
    case "tier":
      return "Choose a supplier tier."
    case "contacts":
      return "Add at least one contact."
    case "payout":
    case "payout._tag":
      return "Choose a payout method."
    case "payout.holder":
      return "Enter the cardholder name."
    case "payout.iban":
      return "Enter the IBAN."
    default:
      if (/^contacts\.\d+\.name$/.test(path)) {
        return "Enter the contact name."
      }
      if (/^contacts\.\d+\.phone$/.test(path)) {
        return "Enter the contact phone number."
      }
      return fallback
  }
}

function uniqueIssues(issues: ReadonlyArray<FormIssue>): Array<FormIssue> {
  const seen = new Set<string>()

  return issues.filter(({ path, message }) => {
    const key = JSON.stringify([path, message])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function validate(state: State) {
  const result = decodeSupplier(candidate(state), { errors: "all" })

  if (Result.isSuccess(result)) {
    return { valid: true as const, supplier: result.success, issues: [] }
  }

  const issues = formatIssues(result.failure.issue).issues.map((issue) => {
    let path = normalizePath(issue.path)

    if (path === "payout._tag" || (state.payout === "" && path.startsWith("payout"))) {
      path = "payout"
    }

    return {
      path,
      message: validationMessage(path, issue.message)
    }
  })

  return { valid: false as const, issues: uniqueIssues(issues) }
}

function rejectionIssues(errors: unknown): Array<FormIssue> {
  const issues: Array<FormIssue> = []

  function collect(value: unknown, path: string): void {
    if (typeof value === "string") {
      if (value.length > 0) {
        issues.push({
          path: path === "payout._tag" ? "payout" : path,
          message: value
        })
      }
      return
    }

    if (Array.isArray(value)) {
      for (const entry of value) collect(entry, path)
      return
    }

    if (typeof value !== "object" || value === null) return

    const record = value as Record<string, unknown>
    const issuePath = normalizePath(record.path ?? record.field ?? path)

    if (typeof record.message === "string") {
      collect(record.message, issuePath)
      return
    }

    if (record.messages !== undefined) {
      collect(record.messages, issuePath)
      return
    }

    if (record.errors !== undefined) {
      collect(record.errors, issuePath)
      return
    }

    for (const [key, entry] of Object.entries(record)) {
      if (key === "_tag" || key === "path" || key === "field" || key === "code") {
        continue
      }

      const nextPath = key === "_form" || key === "form" || key === "root"
        ? ""
        : normalizePath(path === "" ? key : `${path}.${key}`)

      collect(entry, nextPath)
    }
  }

  collect(errors, "")

  return issues.length > 0
    ? uniqueIssues(issues)
    : [{ path: "", message: "The supplier could not be saved. Please try again." }]
}

function edit(
  state: State,
  changes: Partial<State>,
  changedPath: string
): State {
  if (state.saving) return state

  const next = {
    ...state,
    ...changes,
    confirmation: null
  }

  if (!state.submitted) return next

  const previousValidation = validate(state).issues
  const remainingRejections = state.issues.filter((issue) =>
    issue.path !== "" &&
    issue.path !== changedPath &&
    !issue.path.startsWith(`${changedPath}.`) &&
    !previousValidation.some((previous) =>
      previous.path === issue.path && previous.message === issue.message
    )
  )

  return {
    ...next,
    issues: uniqueIssues([...validate(next).issues, ...remainingRejections])
  }
}

function controlId(path: string, state: State): string {
  const contact = /^contacts\.(\d+)\.(name|phone)$/.exec(path)

  if (contact !== null) {
    const row = state.contacts[Number(contact[1])]
    if (row !== undefined) {
      return `supplier-contact-${row.key}-${contact[2]}`
    }
  }

  switch (path) {
    case "tier":
      return "supplier-tier-standard"
    case "contacts":
      return "supplier-add-contact"
    case "payout":
    case "payout._tag":
      return "supplier-payout-card"
    default:
      return `supplier-${path.replace(/\./g, "-")}`
  }
}

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: (_props: {}) => initialState(),

  update: {
    ChangedName: ($, { value }) =>
      $.set(edit(current($), { name: value }, "name")),

    ChangedEmail: ($, { value }) =>
      $.set(edit(current($), { email: value }, "email")),

    ChoseTier: ($, { value }) =>
      $.set(edit(current($), { tier: value }, "tier")),

    AddedContact: ($) => {
      const state = current($)
      return $.set(edit(state, {
        contacts: [
          ...state.contacts,
          { key: state.nextKey, name: "", phone: "" }
        ],
        nextKey: state.nextKey + 1
      }, "contacts"))
    },

    RemovedContact: ($, { key }) => {
      const state = current($)
      return $.set(edit(state, {
        contacts: state.contacts.filter((contact) => contact.key !== key)
      }, "contacts"))
    },

    ChangedContact: ($, { key, field, value }) => {
      const state = current($)
      const index = state.contacts.findIndex((contact) => contact.key === key)

      if (index < 0) return $.set(state)

      return $.set(edit(state, {
        contacts: state.contacts.map((contact) =>
          contact.key === key ? { ...contact, [field]: value } : contact
        )
      }, `contacts.${index}.${field}`))
    },

    ChosePayout: ($, { value }) =>
      $.set(edit(current($), { payout: value }, "payout")),

    ChangedHolder: ($, { value }) =>
      $.set(edit(current($), { holder: value }, "payout.holder")),

    ChangedIban: ($, { value }) =>
      $.set(edit(current($), { iban: value }, "payout.iban")),

    ChangedNotes: ($, { value }) =>
      $.set(edit(current($), { notes: value }, "notes")),

    Submitted: ($) => {
      const state = current($)
      if (state.saving) return $.set(state)

      const result = validate(state)

      const next = {
        ...state,
        submitted: true,
        confirmation: null,
        issues: result.issues
      }

      if (!result.valid) {
        return $.set(next).run(
          HtmlCommand.focus(SummaryRef, () => Component.noop)
        )
      }

      return $.set({ ...next, saving: true }).run(
        Command.match(SaveSupplier.make({ supplier: result.supplier }), {
          onSuccess: (confirmation) => Message.Saved({ confirmation }),
          onFailure: ({ errors }) =>
            Message.Refused({ issues: rejectionIssues(errors) })
        })
      )
    },

    Saved: ($, { confirmation }) =>
      $.set({
        ...current($),
        saving: false,
        submitted: false,
        issues: [],
        confirmation
      }),

    Refused: ($, { issues }) =>
      $.set({
        ...current($),
        saving: false,
        submitted: true,
        confirmation: null,
        issues
      }).run(
        HtmlCommand.focus(SummaryRef, () => Component.noop)
      )
  },

  view: (h, state) => {
    const errorsFor = (path: string) =>
      state.issues.filter((issue) => issue.path === path)

    const attributes = (path: string) => {
      const id = controlId(path, state)
      const invalid = errorsFor(path).length > 0

      return {
        id,
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid ? `${id}-error` : undefined
      }
    }

    const error = (path: string) => {
      const errors = errorsFor(path)

      return h.div
        .attr("id", `${controlId(path, state)}-error`)
        .children(...errors.map((issue, index) =>
          h.p.key(String(index)).children(issue.message)
        ))
    }

    const radioAttributes = (path: string, id: string) => ({
      ...attributes(path),
      id,
      type: "radio",
      name: `supplier-${path}`
    })

    const hasErrors = state.issues.length > 0

    return h.main.children(
      h.h1.children("Supplier details"),
      h.p.children("All fields are required unless marked optional."),

      h.div
        .ref(SummaryRef)
        .attrs({
          tabindex: "-1",
          role: hasErrors ? "alert" : undefined,
          "aria-labelledby": hasErrors ? "supplier-errors-title" : undefined
        })
        .children(
          ...(hasErrors
            ? [
              h.h2.attr("id", "supplier-errors-title").children(
                "Please review the following errors"
              ),
              h.ul.children(
                ...state.issues.map((issue, index) => {
                  const linkable =
                    /^(name|email|tier|contacts|notes|payout|payout\._tag)$/.test(issue.path) ||
                    /^contacts\.\d+\.(name|phone)$/.test(issue.path) ||
                    (issue.path === "payout.holder" && state.payout === "Card") ||
                    (issue.path === "payout.iban" && state.payout === "Transfer")

                  return h.li.key(String(index)).children(
                    linkable
                      ? h.a
                        .attr("href", `#${controlId(issue.path, state)}`)
                        .children(`${fieldLabel(issue.path)} — ${issue.message}`)
                      : issue.message
                  )
                })
              )
            ]
            : [])
        ),

      h.form
        .attr("novalidate", "")
        .attr("aria-busy", state.saving ? "true" : "false")
        .on("submit", Message.Submitted(), { preventDefault: true })
        .children(
          h.fieldset.children(
            h.legend.children("Supplier information"),

            h.div.children(
              h.label.attr("for", "supplier-name").children("Supplier name"),
              h.input
                .attrs({
                  ...attributes("name"),
                  type: "text",
                  name: "name",
                  autocomplete: "organization",
                  "aria-required": "true"
                })
                .value(state.name)
                .disabled(state.saving)
                .on("input", ({ value }) => Message.ChangedName({ value })),
              error("name")
            ),

            h.div.children(
              h.label.attr("for", "supplier-email").children("Email"),
              h.input
                .attrs({
                  ...attributes("email"),
                  type: "email",
                  name: "email",
                  autocomplete: "email",
                  "aria-required": "true"
                })
                .value(state.email)
                .disabled(state.saving)
                .on("input", ({ value }) => Message.ChangedEmail({ value })),
              error("email")
            ),

            h.fieldset.children(
              h.legend.children("Supplier tier"),
              ...(["Standard", "Priority"] as const).map((tier) => {
                const id = `supplier-tier-${tier.toLowerCase()}`

                return h.div.key(tier).children(
                  h.input
                    .attrs({
                      ...radioAttributes("tier", id),
                      value: tier,
                      "aria-required": "true"
                    })
                    .checked(state.tier === tier)
                    .disabled(state.saving)
                    .on("change", Message.ChoseTier({ value: tier })),
                  h.label.attr("for", id).children(tier)
                )
              }),
              error("tier")
            )
          ),

          h.fieldset.children(
            h.legend.children("Contacts"),
            h.p.children("Add at least one contact."),

            ...state.contacts.map((row, index) => {
              const namePath = `contacts.${index}.name`
              const phonePath = `contacts.${index}.phone`

              return h.fieldset.key(String(row.key)).children(
                h.legend.children(`Contact ${index + 1}`),

                h.div.children(
                  h.label
                    .attr("for", controlId(namePath, state))
                    .children("Name"),
                  h.input
                    .attrs({
                      ...attributes(namePath),
                      type: "text",
                      name: namePath,
                      autocomplete: `section-contact${row.key} name`,
                      "aria-required": "true"
                    })
                    .value(row.name)
                    .disabled(state.saving)
                    .on("input", ({ value }) =>
                      Message.ChangedContact({
                        key: row.key,
                        field: "name",
                        value
                      })
                    ),
                  error(namePath)
                ),

                h.div.children(
                  h.label
                    .attr("for", controlId(phonePath, state))
                    .children("Phone number"),
                  h.input
                    .attrs({
                      ...attributes(phonePath),
                      type: "tel",
                      name: phonePath,
                      autocomplete: `section-contact${row.key} tel`,
                      "aria-required": "true"
                    })
                    .value(row.phone)
                    .disabled(state.saving)
                    .on("input", ({ value }) =>
                      Message.ChangedContact({
                        key: row.key,
                        field: "phone",
                        value
                      })
                    ),
                  error(phonePath)
                ),

                h.button
                  .attrs({
                    type: "button",
                    "aria-label": `Remove contact ${index + 1}`
                  })
                  .disabled(state.saving)
                  .on("click", Message.RemovedContact({ key: row.key }))
                  .children("Remove contact")
              )
            }),

            h.button
              .attrs({
                ...attributes("contacts"),
                type: "button"
              })
              .disabled(state.saving)
              .on("click", Message.AddedContact())
              .children("Add contact"),
            error("contacts")
          ),

          h.fieldset.children(
            h.legend.children("Payout method"),

            ...(["Card", "Transfer"] as const).map((method) => {
              const id = `supplier-payout-${method.toLowerCase()}`

              return h.div.key(method).children(
                h.input
                  .attrs({
                    ...radioAttributes("payout", id),
                    value: method,
                    "aria-required": "true"
                  })
                  .checked(state.payout === method)
                  .disabled(state.saving)
                  .on("change", Message.ChosePayout({ value: method })),
                h.label.attr("for", id).children(
                  method === "Card" ? "Card" : "Bank transfer"
                )
              )
            }),

            error("payout"),

            ...(state.payout === "Card"
              ? [
                h.div.key("card-holder").children(
                  h.label
                    .attr("for", "supplier-payout-holder")
                    .children("Cardholder name"),
                  h.input
                    .attrs({
                      ...attributes("payout.holder"),
                      type: "text",
                      name: "payout.holder",
                      autocomplete: "cc-name",
                      "aria-required": "true"
                    })
                    .value(state.holder)
                    .disabled(state.saving)
                    .on("input", ({ value }) =>
                      Message.ChangedHolder({ value })
                    ),
                  error("payout.holder")
                )
              ]
              : state.payout === "Transfer"
              ? [
                h.div.key("transfer-iban").children(
                  h.label
                    .attr("for", "supplier-payout-iban")
                    .children("IBAN"),
                  h.input
                    .attrs({
                      ...attributes("payout.iban"),
                      type: "text",
                      name: "payout.iban",
                      autocomplete: "off",
                      spellcheck: "false",
                      "aria-required": "true"
                    })
                    .value(state.iban)
                    .disabled(state.saving)
                    .on("input", ({ value }) =>
                      Message.ChangedIban({ value })
                    ),
                  error("payout.iban")
                )
              ]
              : [])
          ),

          h.div.children(
            h.label.attr("for", "supplier-notes").children("Notes (optional)"),
            h.textarea
              .attrs({
                ...attributes("notes"),
                name: "notes",
                rows: "4"
              })
              .value(state.notes)
              .disabled(state.saving)
              .on("input", ({ value }) => Message.ChangedNotes({ value })),
            error("notes")
          ),

          h.button
            .attrs({
              type: "submit",
              "aria-disabled": state.saving ? "true" : undefined
            })
            .disabled(state.saving)
            .children(state.saving ? "Saving…" : "Save supplier")
        ),

      h.div
        .attrs({
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true"
        })
        .children(
          state.saving
            ? "Saving supplier…"
            : state.confirmation ?? ""
        )
    )
  }
})
