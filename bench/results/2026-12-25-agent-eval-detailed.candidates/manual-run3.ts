import { Effect, Option, Result, Schema, SchemaIssue } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactRow = Schema.Struct({
  key: Schema.Number,
  name: Schema.String,
  phone: Schema.String
})

const FormError = Schema.Struct({
  path: Schema.String,
  message: Schema.String
})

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

type State = typeof Model.Type
type FieldError = typeof FormError.Type

const Message = UiSchema.TaggedEnum({
  Changed: {
    state: Model,
    path: Schema.String,
    value: Schema.String
  },
  AddedContact: {
    state: Model
  },
  RemovedContact: {
    state: Model,
    key: Schema.Number
  },
  Submitted: {
    state: Model
  },
  Saved: {
    state: Model,
    confirmation: Schema.String
  },
  Refused: {
    state: Model,
    errors: Schema.Array(FormError)
  },
  Focus: {
    id: Schema.String
  }
})

const SummaryRef = Html.ref("SupplierErrorSummary", "div")

const FocusById = Command.make(
  "SupplierFocusById",
  { args: { id: Schema.String } },
  ({ id }) =>
    Renderer.Refs.use((refs) => refs.lookup(SummaryRef)).pipe(
      Effect.map(
        Option.map((summary) => {
          summary.ownerDocument.getElementById(id)?.focus()
        })
      ),
      Effect.as(Component.noop)
    )
)

const decodeSupplier = Schema.decodeUnknownResult(Supplier)
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()
const isState = Schema.is(Model)

function currentState(scope: unknown, fallback: State): State {
  if (typeof scope === "object" && scope !== null) {
    if ("model" in scope && isState(scope.model)) {
      return scope.model
    }
    if ("state" in scope && isState(scope.state)) {
      return scope.state
    }
  }
  return fallback
}

function initialState(): State {
  return {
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
  }
}

function candidate(state: State) {
  return {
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
  }
}

function normalizePath(path: string): string {
  return path
    .replace(/\[(\d+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/^supplier\./, "")
}

function contactPath(index: number, field: string): string {
  return `contacts.${index}.${field}`
}

function fieldId(state: State, path: string): string | undefined {
  switch (path) {
    case "name":
      return "supplier-name"
    case "email":
      return "supplier-email"
    case "tier":
      return state.tier === "Priority"
        ? "supplier-tier-priority"
        : "supplier-tier-standard"
    case "contacts":
      return "supplier-add-contact"
    case "payout":
    case "payout._tag":
      return state.payout === "Transfer"
        ? "supplier-payout-transfer"
        : "supplier-payout-card"
    case "payout.holder":
      return state.payout === "Card"
        ? "supplier-payout-holder"
        : undefined
    case "payout.iban":
      return state.payout === "Transfer"
        ? "supplier-payout-iban"
        : undefined
    case "notes":
      return "supplier-notes"
    default: {
      const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
      if (!match) return undefined

      const row = state.contacts[Number(match[1])]
      return row === undefined
        ? undefined
        : `supplier-contact-${row.key}-${match[2]}`
    }
  }
}

function errorId(state: State, path: string): string {
  return `${fieldId(state, path) ?? "supplier-general"}-error`
}

function fieldLabel(path: string): string {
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
    case "payout._tag":
      return "Payout"
    case "payout.holder":
      return "Holder"
    case "payout.iban":
      return "IBAN"
    case "notes":
      return "Notes"
    default: {
      const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
      if (!match) return path

      return `Contact ${Number(match[1]) + 1} ${
        match[2] === "name" ? "name" : "phone"
      }`
    }
  }
}

function validationMessage(path: string, fallback: string): string {
  switch (path) {
    case "name":
      return "Enter a supplier name."
    case "email":
      return "Enter a valid email address."
    case "tier":
      return "Choose a tier."
    case "contacts":
      return "Add at least one contact."
    case "payout":
    case "payout._tag":
      return "Choose a payout method."
    case "payout.holder":
      return "Enter the card holder's name."
    case "payout.iban":
      return "Enter an IBAN."
    default:
      if (/^contacts\.\d+\.name$/.test(path)) {
        return "Enter a contact name."
      }
      if (/^contacts\.\d+\.phone$/.test(path)) {
        return "Enter a contact phone number."
      }
      return fallback
  }
}

function validationErrors(state: State): ReadonlyArray<FieldError> {
  const result = decodeSupplier(candidate(state), { errors: "all" })
  if (Result.isSuccess(result)) return []

  const errors: Array<FieldError> = []
  const seen = new Set<string>()

  function add(path: string, message: string): void {
    if (seen.has(path)) return
    seen.add(path)
    errors.push({
      path,
      message: validationMessage(path, message)
    })
  }

  for (const issue of formatIssues(result.failure.issue).issues) {
    const path = normalizePath(
      (issue.path ?? [])
        .map((segment) =>
          typeof segment === "object" &&
          segment !== null &&
          "key" in segment
            ? String(segment.key)
            : String(segment)
        )
        .join(".")
    )

    if (path === "payout" || path.startsWith("payout.")) {
      if (state.payout === "Card" && state.holder === "") {
        add("payout.holder", issue.message)
      } else if (state.payout === "Transfer" && state.iban === "") {
        add("payout.iban", issue.message)
      } else {
        add(path, issue.message)
      }
    } else {
      add(path, issue.message)
    }
  }

  if (state.contacts.length === 0) {
    add("contacts", "Add at least one contact.")
  }

  return errors
}

function changeField(state: State, path: string, value: string): State {
  let next: State

  switch (path) {
    case "name":
      next = { ...state, name: value }
      break
    case "email":
      next = { ...state, email: value }
      break
    case "tier":
      next = { ...state, tier: value }
      break
    case "payout._tag":
      next = { ...state, payout: value }
      break
    case "payout.holder":
      next = { ...state, holder: value }
      break
    case "payout.iban":
      next = { ...state, iban: value }
      break
    case "notes":
      next = { ...state, notes: value }
      break
    default: {
      const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
      if (!match) return state

      const index = Number(match[1])
      const field = match[2]

      next = {
        ...state,
        contacts: state.contacts.map((row, i) => {
          if (i !== index) return row
          return field === "name"
            ? { ...row, name: value }
            : { ...row, phone: value }
        })
      }
    }
  }

  const affected = (error: FieldError): boolean =>
    error.path === path ||
    (path === "payout._tag" &&
      (error.path === "payout" || error.path.startsWith("payout.")))

  const hadError = state.errors.some((error) => error.path === path)
  const remaining = state.errors.filter((error) => !affected(error))

  if (hadError && path !== "payout._tag") {
    const existing = validationErrors(state).find(
      (error) => error.path === path
    )
    const wasClientError =
      existing !== undefined &&
      state.errors.some(
        (error) =>
          error.path === path && error.message === existing.message
      )

    if (wasClientError) {
      const current = validationErrors(next).find(
        (error) => error.path === path
      )
      if (current !== undefined) remaining.push(current)
    }
  }

  return {
    ...next,
    errors: remaining,
    confirmation: ""
  }
}

function removeContact(state: State, key: number): State {
  const index = state.contacts.findIndex((row) => row.key === key)
  if (index < 0) return state

  const errors: Array<FieldError> = []

  for (const error of state.errors) {
    const match = /^contacts\.(\d+)(.*)$/.exec(error.path)
    if (!match) {
      errors.push(error)
      continue
    }

    const position = Number(match[1])
    if (position === index) continue

    errors.push(
      position > index
        ? {
            ...error,
            path: `contacts.${position - 1}${match[2] ?? ""}`
          }
        : error
    )
  }

  return {
    ...state,
    contacts: state.contacts.filter((row) => row.key !== key),
    errors,
    confirmation: ""
  }
}

export const SupplierPage = Html.component({
  name: "SupplierPage",
  model: Model,
  message: Message
}).make({
  init: () => initialState(),

  update: {
    Changed: ($, { state, path, value }) => {
      const current = currentState($, state)
      return $.set(
        current.saving ? current : changeField(current, path, value)
      )
    },

    AddedContact: ($, { state }) => {
      const current = currentState($, state)
      if (current.saving) return $.set(current)

      return $.set({
        ...current,
        contacts: [
          ...current.contacts,
          {
            key: current.nextKey,
            name: "",
            phone: ""
          }
        ],
        nextKey: current.nextKey + 1,
        errors: current.errors.filter(
          (error) => error.path !== "contacts"
        ),
        confirmation: ""
      })
    },

    RemovedContact: ($, { state, key }) => {
      const current = currentState($, state)
      return $.set(
        current.saving ? current : removeContact(current, key)
      )
    },

    Submitted: ($, { state }) => {
      const current = currentState($, state)
      if (current.saving) return $.set(current)

      const decoded = decodeSupplier(candidate(current), {
        errors: "all"
      })

      if (Result.isFailure(decoded)) {
        return $.set({
          ...current,
          errors: validationErrors(current),
          confirmation: ""
        }).run(HtmlCommand.focus(SummaryRef, () => Component.noop))
      }

      const pending: State = {
        ...current,
        errors: [],
        saving: true,
        confirmation: ""
      }

      return $.set(pending).run(
        Command.match(
          SaveSupplier.make({ supplier: decoded.success }),
          {
            onSuccess: (confirmation) =>
              Message.Saved({ state: pending, confirmation }),
            onFailure: ({ errors }) =>
              Message.Refused({
                state: pending,
                errors: errors.map((error) => ({
                  path: normalizePath(error.path),
                  message: error.message
                }))
              })
          }
        )
      )
    },

    Saved: ($, { state, confirmation }) =>
      $.set({
        ...state,
        saving: false,
        errors: [],
        confirmation
      }),

    Refused: ($, { state, errors }) =>
      $.set({
        ...state,
        saving: false,
        errors,
        confirmation: ""
      }).run(HtmlCommand.focus(SummaryRef, () => Component.noop)),

    Focus: ($, { id }) => $.run(FocusById.make({ id }))
  },

  view: (h, state) => {
    const errorsFor = (path: string) =>
      state.errors.filter((error) => error.path === path)

    const accessibility = (path: string) => {
      const invalid = errorsFor(path).length > 0
      return {
        "aria-invalid": invalid ? ("true" as const) : undefined,
        "aria-describedby": invalid ? errorId(state, path) : undefined
      }
    }

    const inlineErrors = (path: string) => {
      const errors = errorsFor(path)
      return errors.length === 0
        ? []
        : [
            h.div
              .attr("id", errorId(state, path))
              .children(
                ...errors.map((error) =>
                  h.p.children(error.message)
                )
              )
          ]
    }

    const textField = (
      path: string,
      label: string,
      value: string,
      type: "text" | "email" | "tel" = "text"
    ) => {
      const id = fieldId(state, path) ?? path

      return h.div.children(
        h.label.attr("for", id).children(label),
        h.input
          .attrs({
            id,
            name: path,
            type,
            ...accessibility(path)
          })
          .value(value)
          .disabled(state.saving)
          .on("input", ({ value }) =>
            Message.Changed({ state, path, value })
          ),
        ...inlineErrors(path)
      )
    }

    const radio = (
      path: string,
      name: string,
      id: string,
      option: string,
      selected: string
    ) =>
      h.div.children(
        h.input
          .attrs({
            id,
            type: "radio",
            name,
            value: option,
            ...accessibility(path)
          })
          .checked(selected === option)
          .disabled(state.saving)
          .on(
            "change",
            Message.Changed({ state, path, value: option })
          ),
        h.label.attr("for", id).children(option)
      )

    const payoutPath =
      errorsFor("payout").length > 0 ? "payout" : "payout._tag"

    const summary =
      state.errors.length === 0
        ? []
        : [
            h.div
              .ref(SummaryRef)
              .attrs({
                id: "supplier-error-summary",
                tabindex: "-1",
                "aria-labelledby": "supplier-error-heading"
              })
              .children(
                h.h2
                  .attr("id", "supplier-error-heading")
                  .children("Please correct the following errors"),
                h.ul.children(
                  ...state.errors.map((error) => {
                    const id = fieldId(state, error.path)

                    return id === undefined
                      ? h.li.children(error.message)
                      : h.li.children(
                          h.a
                            .attr("href", `#${id}`)
                            .on("click", Message.Focus({ id }), {
                              preventDefault: true
                            })
                            .children(
                              `${fieldLabel(error.path)}: ${error.message}`
                            )
                        )
                  })
                )
              )
          ]

    return h.form
      .attr("novalidate", "")
      .on("submit", Message.Submitted({ state }), {
        preventDefault: true
      })
      .children(
        h.h1.children("Supplier"),

        textField("name", "Name", state.name),
        textField("email", "Email", state.email, "email"),

        h.fieldset.children(
          h.legend.children("Tier"),
          radio(
            "tier",
            "tier",
            "supplier-tier-standard",
            "Standard",
            state.tier
          ),
          radio(
            "tier",
            "tier",
            "supplier-tier-priority",
            "Priority",
            state.tier
          ),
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
                  textField(
                    contactPath(index, "name"),
                    "Name",
                    row.name
                  ),
                  textField(
                    contactPath(index, "phone"),
                    "Phone",
                    row.phone,
                    "tel"
                  ),
                  h.button
                    .attrs({
                      type: "button",
                      "aria-label": `Remove contact ${index + 1}`
                    })
                    .disabled(state.saving)
                    .on(
                      "click",
                      Message.RemovedContact({
                        state,
                        key: row.key
                      })
                    )
                    .children("Remove contact")
                )
            )
          ),
          h.button
            .attrs({
              id: "supplier-add-contact",
              type: "button",
              ...accessibility("contacts")
            })
            .disabled(state.saving)
            .on("click", Message.AddedContact({ state }))
            .children("Add contact"),
          ...inlineErrors("contacts")
        ),

        h.fieldset.children(
          h.legend.children("Payout"),
          ...(["Card", "Transfer"] as const).map((option) => {
            const id = `supplier-payout-${option.toLowerCase()}`
            return h.div.children(
              h.input
                .attrs({
                  id,
                  type: "radio",
                  name: "payout",
                  value: option,
                  ...accessibility(payoutPath)
                })
                .checked(state.payout === option)
                .disabled(state.saving)
                .on(
                  "change",
                  Message.Changed({
                    state,
                    path: "payout._tag",
                    value: option
                  })
                ),
              h.label.attr("for", id).children(option)
            )
          }),
          ...inlineErrors("payout"),
          ...inlineErrors("payout._tag"),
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
          .children(
            state.saving ? "Saving supplier…" : state.confirmation
          )
      )
  }
})
