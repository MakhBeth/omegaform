import { Result, Schema } from "effect"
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
  tier: Schema.Literals(["Standard", "Priority"]),
  contacts: Schema.Array(ContactRow),
  nextKey: Schema.Number,
  payout: Schema.Literals(["Card", "Transfer"]),
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String,
  errors: Schema.Array(FormError),
  saving: Schema.Boolean,
  confirmation: Schema.NullOr(Schema.String)
})

type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
  Changed: {
    field: Schema.Literals(["name", "email", "holder", "iban", "notes"]),
    value: Schema.String
  },
  ChoseTier: {
    value: Schema.Literals(["Standard", "Priority"])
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
  ChosePayout: {
    value: Schema.Literals(["Card", "Transfer"])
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
const decodeEmail = Schema.decodeUnknownResult(Supplier.fields.email)

const initialModel = (): Model => ({
  name: initialSupplier.name,
  email: "",
  tier: "Standard",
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
  confirmation: null
})

const contactPath = (key: number, field: "name" | "phone") =>
  `contacts.${key}.${field}`

const fieldId = (path: string): string => {
  switch (path) {
    case "tier":
      return "supplier-tier-standard"
    case "contacts":
      return "supplier-add-contact"
    case "payout":
    case "payout._tag":
      return "supplier-payout-card"
    default:
      return `supplier-${path.replaceAll(".", "-")}`
  }
}

const errorId = (path: string) => `${fieldId(path)}-error`

const normalizeServerPath = (state: Model, rawPath: string): string => {
  const path = rawPath
    .replace(/^supplier\./, "")
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/^\//, "")
    .replaceAll("/", ".")

  const contact = /^contacts\.(\d+)\.(name|phone)$/.exec(path)

  if (contact !== null) {
    const row = state.contacts[Number(contact[1])]
    const field = contact[2]
    if (row !== undefined && (field === "name" || field === "phone")) {
      return contactPath(row.key, field)
    }
    return "contacts"
  }

  switch (path) {
    case "holder":
      return "payout.holder"
    case "iban":
      return "payout.iban"
    case "payout._tag":
      return "payout"
    default:
      return path
  }
}

const validationErrors = (state: Model): Array<FormError> => {
  const errors: Array<FormError> = []

  const add = (path: string, message: string) => {
    errors.push({ path, message, server: false })
  }

  if (state.name.length === 0) {
    add("name", "Enter a supplier name.")
  }

  if (Result.isFailure(decodeEmail(state.email))) {
    add(
      "email",
      state.email.length === 0
        ? "Enter an email address."
        : "Enter a valid email address."
    )
  }

  if (state.contacts.length === 0) {
    add("contacts", "Add at least one contact.")
  }

  state.contacts.forEach((contact, index) => {
    if (contact.name.length === 0) {
      add(
        contactPath(contact.key, "name"),
        `Enter a name for contact ${index + 1}.`
      )
    }

    if (contact.phone.length === 0) {
      add(
        contactPath(contact.key, "phone"),
        `Enter a phone number for contact ${index + 1}.`
      )
    }
  })

  if (state.payout === "Card" && state.holder.length === 0) {
    add("payout.holder", "Enter the card holder's name.")
  }

  if (state.payout === "Transfer" && state.iban.length === 0) {
    add("payout.iban", "Enter an IBAN.")
  }

  return errors
}

const edited = (state: Model, paths: ReadonlyArray<string>): Model => {
  const remaining = state.errors.filter(
    (error) => !paths.includes(error.path)
  )

  const previousClientPaths = new Set(
    state.errors
      .filter((error) => !error.server && paths.includes(error.path))
      .map((error) => error.path)
  )

  const current =
    previousClientPaths.size === 0
      ? []
      : validationErrors(state).filter((error) =>
          previousClientPaths.has(error.path)
        )

  return {
    ...state,
    errors: [...remaining, ...current],
    confirmation: null
  }
}

const candidate = (state: Model) => ({
  name: state.name,
  email: state.email,
  tier: state.tier,
  contacts: state.contacts.map(({ name, phone }) => ({ name, phone })),
  payout:
    state.payout === "Card"
      ? { _tag: "Card", holder: state.holder }
      : { _tag: "Transfer", iban: state.iban },
  notes: state.notes === "" ? null : state.notes
})

const fieldLabel = (state: Model, path: string): string | undefined => {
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
      return state.payout === "Card" ? "Holder" : undefined
    case "payout.iban":
      return state.payout === "Transfer" ? "IBAN" : undefined
    case "notes":
      return "Notes"
    default: {
      const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
      if (match === null) return undefined

      const index = state.contacts.findIndex(
        (row) => row.key === Number(match[1])
      )

      if (index < 0) return undefined

      return `Contact ${index + 1} ${match[2] === "name" ? "name" : "phone"}`
    }
  }
}

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: (_props: {}) => initialModel(),

  update: {
    Changed: ($, { field, value }) => {
      const state = $.state
      if (state.saving) return $.set(state)

      const path =
        field === "holder" || field === "iban" ? `payout.${field}` : field

      return $.set(
        edited(
          { ...state, [field]: value },
          field === "holder" || field === "iban"
            ? [path, "payout"]
            : [path]
        )
      )
    },

    ChoseTier: ($, { value }) => {
      const state = $.state
      if (state.saving) return $.set(state)

      return $.set(edited({ ...state, tier: value }, ["tier"]))
    },

    ChangedContact: ($, { key, field, value }) => {
      const state = $.state
      if (state.saving) return $.set(state)

      const contacts = state.contacts.map((row) =>
        row.key === key ? { ...row, [field]: value } : row
      )

      return $.set(
        edited({ ...state, contacts }, [contactPath(key, field), "contacts"])
      )
    },

    AddedContact: ($) => {
      const state = $.state
      if (state.saving) return $.set(state)

      return $.set(
        edited(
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
      const state = $.state
      if (state.saving) return $.set(state)

      const contacts = state.contacts.filter((row) => row.key !== key)

      return $.set(
        edited(
          {
            ...state,
            contacts,
            errors: state.errors.filter(
              (error) => !error.path.startsWith(`contacts.${key}.`)
            )
          },
          ["contacts"]
        )
      )
    },

    ChosePayout: ($, { value }) => {
      const state = $.state
      if (state.saving) return $.set(state)

      return $.set(
        edited(
          { ...state, payout: value },
          ["payout", "payout.holder", "payout.iban"]
        )
      )
    },

    Submitted: ($) => {
      const state = $.state
      if (state.saving) return $.set(state)

      const decoded = decodeSupplier(candidate(state), { errors: "all" })

      if (Result.isFailure(decoded)) {
        const errors = validationErrors(state)

        return $.set({
          ...state,
          errors:
            errors.length > 0
              ? errors
              : [
                  {
                    path: "",
                    message: "Check the supplier details and try again.",
                    server: false
                  }
                ],
          confirmation: null
        }).run(HtmlCommand.focus(SummaryRef, () => Component.noop))
      }

      return $.set({
        ...state,
        errors: [],
        saving: true,
        confirmation: null
      }).run(
        Command.match(SaveSupplier.make({ supplier: decoded.success }), {
          onSuccess: (confirmation) => Message.Saved({ confirmation }),
          onFailure: ({ errors }) =>
            Message.Refused({
              errors: errors.map(({ path, message }) => ({ path, message }))
            })
        })
      )
    },

    Saved: ($, { confirmation }) =>
      $.set({
        ...$.state,
        saving: false,
        errors: [],
        confirmation
      }),

    Refused: ($, { errors }) => {
      const state = $.state

      return $.set({
        ...state,
        saving: false,
        confirmation: null,
        errors: errors.map(({ path, message }) => ({
          path: normalizeServerPath(state, path),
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
        "aria-invalid": invalid ? ("true" as const) : undefined,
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
      field: "name" | "email" | "holder" | "iban" | "notes",
      label: string,
      path: string = field
    ) =>
      h.div.children(
        h.label.attr("for", fieldId(path)).children(label),
        h.input
          .attrs({
            id: fieldId(path),
            name: path,
            type: field === "email" ? "email" : "text",
            ...accessibility(path)
          })
          .value(state[field])
          .disabled(state.saving)
          .on("input", ({ value }) => Message.Changed({ field, value })),
        ...inlineErrors(path)
      )

    const contactField = (
      row: typeof ContactRow.Type,
      index: number,
      field: "name" | "phone"
    ) => {
      const path = contactPath(row.key, field)

      return h.div.children(
        h.label
          .attr("for", fieldId(path))
          .children(field === "name" ? "Name" : "Phone"),
        h.input
          .attrs({
            id: fieldId(path),
            name: `contacts.${index}.${field}`,
            type: "text",
            ...accessibility(path)
          })
          .value(row[field])
          .disabled(state.saving)
          .on("input", ({ value }) =>
            Message.ChangedContact({ key: row.key, field, value })
          ),
        ...inlineErrors(path)
      )
    }

    const tierChoice = (value: "Standard" | "Priority") => {
      const id = `supplier-tier-${value.toLowerCase()}`

      return h.div.children(
        h.input
          .attrs({
            id,
            type: "radio",
            name: "tier",
            value,
            ...accessibility("tier")
          })
          .checked(state.tier === value)
          .disabled(state.saving)
          .on("change", Message.ChoseTier({ value })),
        h.label.attr("for", id).children(value)
      )
    }

    const payoutChoice = (value: "Card" | "Transfer") => {
      const id = `supplier-payout-${value.toLowerCase()}`

      return h.div.children(
        h.input
          .attrs({
            id,
            type: "radio",
            name: "payout",
            value,
            ...accessibility("payout")
          })
          .checked(state.payout === value)
          .disabled(state.saving)
          .on("change", Message.ChosePayout({ value })),
        h.label.attr("for", id).children(value)
      )
    }

    return h.form
      .attr("novalidate", "")
      .on("submit", Message.Submitted(), { preventDefault: true })
      .children(
        h.h1.children("Supplier"),

        textField("name", "Name"),
        textField("email", "Email"),

        h.fieldset.children(
          h.legend.children("Tier"),
          tierChoice("Standard"),
          tierChoice("Priority"),
          ...inlineErrors("tier")
        ),

        h.fieldset.children(
          h.legend.children("Contacts"),
          h.div.children(
            ...state.contacts.map((row, index) =>
              h.fieldset
                .key(String(row.key))
                .children(
                  h.legend.children(`Contact ${index + 1}`),
                  contactField(row, index, "name"),
                  contactField(row, index, "phone"),
                  h.button
                    .attrs({
                      type: "button",
                      "aria-label": `Remove contact ${index + 1}`
                    })
                    .disabled(state.saving)
                    .on("click", Message.RemovedContact({ key: row.key }))
                    .children("Remove contact")
                )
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
          payoutChoice("Card"),
          payoutChoice("Transfer"),
          ...inlineErrors("payout"),
          state.payout === "Card"
            ? textField("holder", "Holder", "payout.holder")
            : textField("iban", "IBAN", "payout.iban")
        ),

        textField("notes", "Notes (optional)"),

        ...(state.errors.length === 0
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
                    ...state.errors.map((error) => {
                      const label = fieldLabel(state, error.path)

                      return label === undefined
                        ? h.li.children(error.message)
                        : h.li.children(
                            h.a
                              .attr("href", `#${fieldId(error.path)}`)
                              .children(`${label}: ${error.message}`)
                          )
                    })
                  )
                )
            ]),

        h.button
          .attrs({
            type: "submit",
            "aria-disabled": state.saving ? "true" : undefined
          })
          .children("Save"),

        h.div
          .attr("role", "status")
          .children(state.saving ? "Saving…" : (state.confirmation ?? ""))
      )
  }
})
