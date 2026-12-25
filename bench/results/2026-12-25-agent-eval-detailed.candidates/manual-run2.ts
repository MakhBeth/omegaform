import { Result, Schema, SchemaIssue } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactRow = Schema.Struct({
  key: Schema.Number,
  name: Schema.String,
  phone: Schema.String
})

const FormError = Schema.Struct({
  path: Schema.String,
  message: Schema.String,
  server: Schema.Boolean
})

type FormError = typeof FormError.Type

const Model = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  tier: Schema.String,
  contacts: Schema.Array(ContactRow),
  nextKey: Schema.Number,
  payout: Schema.String,
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String,
  errors: Schema.Array(FormError),
  saving: Schema.Boolean,
  confirmation: Schema.String
})

type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
  Changed: {
    path: Schema.String,
    value: Schema.String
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
  Refused: {
    errors: Schema.Array(
      Schema.Struct({
        path: Schema.String,
        message: Schema.String
      })
    )
  }
})

const SummaryRef = Html.ref("SupplierErrorSummary", "div")

const decodeSupplier = Schema.decodeUnknownResult(Supplier)
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

const initialModel = (): Model => ({
  name: initialSupplier.name,
  email: "",
  tier: "",
  contacts: initialSupplier.contacts.map((contact, key) => ({
    key,
    name: contact.name,
    phone: contact.phone
  })),
  nextKey: initialSupplier.contacts.length,
  payout: "Card",
  holder: "",
  iban: "",
  notes: "",
  errors: [],
  saving: false,
  confirmation: ""
})

const decode = (state: Model) =>
  decodeSupplier(
    {
      name: state.name,
      email: state.email,
      tier: state.tier,
      contacts: state.contacts.map(({ name, phone }) => ({
        name,
        phone
      })),
      payout:
        state.payout === "Transfer"
          ? { _tag: "Transfer", iban: state.iban }
          : { _tag: "Card", holder: state.holder },
      notes: state.notes === "" ? null : state.notes
    },
    { errors: "all" }
  )

const normalizePath = (path: string): string =>
  path
    .replace(/^supplier\./, "")
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/^\./, "")

const stablePath = (state: Model, rawPath: string): string => {
  const path = normalizePath(rawPath)
  const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)

  if (match !== null) {
    const row = state.contacts[Number(match[1])]
    return row === undefined
      ? "contacts"
      : `contact.${row.key}.${match[2]}`
  }

  if (path === "payout" || path === "payout._tag") {
    return state.payout === "Transfer" ? "payout.iban" : "payout.holder"
  }

  return path
}

const fieldId = (path: string): string => {
  switch (path) {
    case "tier":
      return "supplier-tier-standard"
    case "payout":
      return "supplier-payout-card"
    case "contacts":
      return "supplier-add-contact"
    default:
      return `supplier-${path.replace(/\./g, "-")}`
  }
}

const errorId = (path: string): string => `${fieldId(path)}-error`

const fieldLabel = (state: Model, path: string): string => {
  switch (path) {
    case "name":
      return "Name"
    case "email":
      return "Email"
    case "tier":
      return "Tier"
    case "contacts":
      return "Contacts"
    case "payout":
      return "Payout"
    case "payout.holder":
      return "Holder"
    case "payout.iban":
      return "IBAN"
    case "notes":
      return "Notes"
    default: {
      const match = /^contact\.(\d+)\.(name|phone)$/.exec(path)
      if (match !== null) {
        const index = state.contacts.findIndex(
          (row) => row.key === Number(match[1])
        )
        return `Contact ${index + 1} ${match[2] === "name" ? "name" : "phone"}`
      }
      return path
    }
  }
}

const validationMessage = (path: string, fallback: string): string => {
  switch (path) {
    case "name":
      return "Enter a name."
    case "email":
      return "Enter a valid email address."
    case "tier":
      return "Choose a tier."
    case "contacts":
      return "Add at least one contact."
    case "payout.holder":
      return "Enter the card holder."
    case "payout.iban":
      return "Enter an IBAN."
    default:
      if (/^contact\.\d+\.name$/.test(path)) {
        return "Enter a contact name."
      }
      if (/^contact\.\d+\.phone$/.test(path)) {
        return "Enter a phone number."
      }
      return fallback
  }
}

const validate = (state: Model): ReadonlyArray<FormError> => {
  const result = decode(state)

  if (Result.isSuccess(result)) {
    return []
  }

  const errors: Array<FormError> = []
  const seen = new Set<string>()

  const add = (path: string, message: string): void => {
    if (!seen.has(path)) {
      seen.add(path)
      errors.push({
        path,
        message: validationMessage(path, message),
        server: false
      })
    }
  }

  for (const issue of formatIssues(result.failure.issue).issues) {
    const rawPath = (issue.path ?? [])
      .map((segment) =>
        typeof segment === "object" && segment !== null && "key" in segment
          ? String(segment.key)
          : String(segment)
      )
      .join(".")

    const path = stablePath(state, rawPath)

    if (path.startsWith("payout.")) {
      add(
        state.payout === "Transfer" ? "payout.iban" : "payout.holder",
        issue.message
      )
    } else {
      add(path, issue.message)
    }
  }

  return errors
}

const afterEdit = (
  state: Model,
  changedPaths: ReadonlyArray<string>
): Model => {
  const changed = new Set(changedPaths)
  const needsValidation = state.errors.some(
    (error) => !error.server && changed.has(error.path)
  )

  const remainingInvalid = needsValidation
    ? new Set(validate(state).map((error) => error.path))
    : new Set<string>()

  return {
    ...state,
    confirmation: "",
    errors: state.errors.filter(
      (error) =>
        !changed.has(error.path) ||
        (!error.server && remainingInvalid.has(error.path))
    )
  }
}

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: () => initialModel(),

  update: {
    Changed: ($, { path, value }) => {
      const state = $.model

      if (state.saving) {
        return $.set(state)
      }

      switch (path) {
        case "name":
          return $.set(afterEdit({ ...state, name: value }, [path]))
        case "email":
          return $.set(afterEdit({ ...state, email: value }, [path]))
        case "tier":
          return $.set(afterEdit({ ...state, tier: value }, [path]))
        case "notes":
          return $.set(afterEdit({ ...state, notes: value }, [path]))
        case "payout.holder":
          return $.set(afterEdit({ ...state, holder: value }, [path]))
        case "payout.iban":
          return $.set(afterEdit({ ...state, iban: value }, [path]))
        case "payout":
          return $.set({
            ...state,
            payout: value,
            confirmation: "",
            errors: state.errors.filter(
              (error) =>
                error.path !== "payout" &&
                error.path !== "payout.holder" &&
                error.path !== "payout.iban"
            )
          })
        default:
          return $.set(state)
      }
    },

    ChangedContact: ($, { key, field, value }) => {
      const state = $.model

      if (state.saving) {
        return $.set(state)
      }

      const contacts = state.contacts.map((row) =>
        row.key === key ? { ...row, [field]: value } : row
      )

      return $.set(
        afterEdit({ ...state, contacts }, [
          `contact.${key}.${field}`,
          "contacts"
        ])
      )
    },

    AddedContact: ($) => {
      const state = $.model

      if (state.saving) {
        return $.set(state)
      }

      return $.set(
        afterEdit(
          {
            ...state,
            contacts: [
              ...state.contacts,
              { key: state.nextKey, name: "", phone: "" }
            ],
            nextKey: state.nextKey + 1
          },
          ["contacts"]
        )
      )
    },

    RemovedContact: ($, { key }) => {
      const state = $.model

      if (state.saving) {
        return $.set(state)
      }

      return $.set(
        afterEdit(
          {
            ...state,
            contacts: state.contacts.filter((row) => row.key !== key),
            errors: state.errors.filter(
              (error) => !error.path.startsWith(`contact.${key}.`)
            )
          },
          ["contacts"]
        )
      )
    },

    Submitted: ($) => {
      const state = $.model

      if (state.saving) {
        return $.set(state)
      }

      const result = decode(state)

      if (Result.isFailure(result)) {
        return $.set({
          ...state,
          errors: validate(state),
          confirmation: ""
        }).run(HtmlCommand.focus(SummaryRef, () => Component.noop))
      }

      return $.set({
        ...state,
        errors: [],
        confirmation: "",
        saving: true
      }).run(
        Command.match(SaveSupplier.make({ supplier: result.success }), {
          onSuccess: (confirmation) => Message.Saved({ confirmation }),
          onFailure: ({ errors }) =>
            Message.Refused({
              errors: errors.map(({ path, message }) => ({
                path,
                message
              }))
            })
        })
      )
    },

    Saved: ($, { confirmation }) =>
      $.set({
        ...$.model,
        saving: false,
        errors: [],
        confirmation
      }),

    Refused: ($, { errors }) => {
      const state = $.model

      return $.set({
        ...state,
        saving: false,
        confirmation: "",
        errors: errors.map(({ path, message }) => ({
          path: stablePath(state, path),
          message,
          server: true
        }))
      }).run(HtmlCommand.focus(SummaryRef, () => Component.noop))
    }
  },

  view: (h, state) => {
    const errorsFor = (path: string) =>
      state.errors.filter((error) => error.path === path)

    const accessibility = (path: string) => {
      const invalid = errorsFor(path).length > 0

      return {
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid ? errorId(path) : undefined
      }
    }

    const inlineErrors = (path: string) => {
      const errors = errorsFor(path)

      return errors.length === 0
        ? []
        : [
            h.div
              .attr("id", errorId(path))
              .children(
                ...errors.map((error) => h.p.children(error.message))
              )
          ]
    }

    const textField = (
      path: string,
      label: string,
      value: string
    ) =>
      h.div.key(path).children(
        h.label.attr("for", fieldId(path)).children(label),
        h.input
          .attrs({
            id: fieldId(path),
            name: path,
            type: "text",
            ...accessibility(path)
          })
          .value(value)
          .disabled(state.saving)
          .on("input", ({ value }) => Message.Changed({ path, value })),
        ...inlineErrors(path)
      )

    const contactField = (
      row: typeof ContactRow.Type,
      field: "name" | "phone",
      label: string
    ) => {
      const path = `contact.${row.key}.${field}`

      return h.div.key(path).children(
        h.label.attr("for", fieldId(path)).children(label),
        h.input
          .attrs({
            id: fieldId(path),
            name: path,
            type: "text",
            ...accessibility(path)
          })
          .value(row[field])
          .disabled(state.saving)
          .on("input", ({ value }) =>
            Message.ChangedContact({
              key: row.key,
              field,
              value
            })
          ),
        ...inlineErrors(path)
      )
    }

    const radio = (
      path: "tier" | "payout",
      option: string,
      selected: string
    ) => {
      const id = `supplier-${path}-${option.toLowerCase()}`

      return h.div.key(id).children(
        h.input
          .attrs({
            id,
            type: "radio",
            name: path,
            value: option,
            ...accessibility(path)
          })
          .checked(selected === option)
          .disabled(state.saving)
          .on("change", Message.Changed({ path, value: option })),
        h.label.attr("for", id).children(option)
      )
    }

    const summary =
      state.errors.length === 0
        ? []
        : [
            h.div
              .ref(SummaryRef)
              .attrs({
                id: "supplier-error-summary",
                tabindex: "-1",
                role: "alert",
                "aria-labelledby": "supplier-error-heading"
              })
              .children(
                h.h2
                  .attr("id", "supplier-error-heading")
                  .children("There is a problem"),
                h.ul.children(
                  ...state.errors.map((error, index) =>
                    h.li.key(String(index)).children(
                      error.path === ""
                        ? error.message
                        : h.a
                            .attr("href", `#${fieldId(error.path)}`)
                            .children(
                              `${fieldLabel(state, error.path)}: ${error.message}`
                            )
                    )
                  )
                )
              )
          ]

    return h.form
      .attr("novalidate", "")
      .on("submit", Message.Submitted(), { preventDefault: true })
      .children(
        textField("name", "Name", state.name),
        textField("email", "Email", state.email),

        h.fieldset.children(
          h.legend.children("Tier"),
          radio("tier", "Standard", state.tier),
          radio("tier", "Priority", state.tier),
          ...inlineErrors("tier")
        ),

        h.fieldset.children(
          h.legend.children("Contacts"),
          ...state.contacts.map((row, index) =>
            h.fieldset.key(String(row.key)).children(
              h.legend.children(`Contact ${index + 1}`),
              contactField(row, "name", "Name"),
              contactField(row, "phone", "Phone"),
              h.button
                .attrs({
                  type: "button",
                  "aria-label": `Remove contact ${index + 1}`
                })
                .disabled(state.saving)
                .on("click", Message.RemovedContact({ key: row.key }))
                .children("Remove contact")
            )
          ),
          h.button
            .attrs({
              id: fieldId("contacts"),
              type: "button",
              ...accessibility("contacts")
            })
            .disabled(state.saving)
            .on("click", Message.AddedContact())
            .children("Add contact"),
          ...inlineErrors("contacts")
        ),

        h.fieldset.children(
          h.legend.children("Payout"),
          radio("payout", "Card", state.payout),
          radio("payout", "Transfer", state.payout),
          ...inlineErrors("payout"),
          state.payout === "Transfer"
            ? textField("payout.iban", "IBAN", state.iban)
            : textField("payout.holder", "Holder", state.holder)
        ),

        textField("notes", "Notes (optional)", state.notes),

        ...summary,

        h.button
          .attrs({
            type: "submit",
            "aria-disabled": state.saving ? "true" : undefined
          })
          .children("Save"),

        h.div
          .attr("role", "status")
          .children(state.saving ? "Saving…" : state.confirmation)
      )
  }
})
