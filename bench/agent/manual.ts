import { Effect, Option, Result, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { initialSupplier, SaveSupplier, Supplier } from "./contract.ts"

const ContactRow = Schema.Struct({ key: Schema.Finite, name: Schema.String, phone: Schema.String })
const FieldError = Schema.Struct({ path: Schema.String, message: Schema.String })

const Model = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  tier: Schema.String,
  contacts: Schema.Array(ContactRow),
  nextKey: Schema.Finite,
  payoutTag: Schema.String,
  holder: Schema.String,
  iban: Schema.String,
  notes: Schema.String,
  shownPaths: Schema.Array(Schema.String),
  serverErrors: Schema.Array(FieldError),
  saving: Schema.Boolean,
  status: Schema.String,
  saved: Schema.String
})

type State = typeof Model.Type

const Message = UiSchema.TaggedEnum({
  ChangedName: { value: Schema.String },
  ChangedEmail: { value: Schema.String },
  ChangedTier: { value: Schema.String },
  ChangedContactName: { key: Schema.Finite, value: Schema.String },
  ChangedContactPhone: { key: Schema.Finite, value: Schema.String },
  AddedContact: {},
  RemovedContact: { key: Schema.Finite },
  ChangedPayoutTag: { value: Schema.String },
  ChangedHolder: { value: Schema.String },
  ChangedIban: { value: Schema.String },
  ChangedNotes: { value: Schema.String },
  FocusedField: { id: Schema.String },
  Submitted: {},
  Saved: { summary: Schema.String },
  Refused: { errors: Schema.Array(FieldError) }
})

const SummaryRef = Html.ref("ManualSupplierSummary", "div")
const SubmitRef = Html.ref("ManualSupplierSubmit", "button")

const FocusById = Command.make("ManualSupplier.focusById", { args: { id: Schema.String } }, ({ id }) =>
  Renderer.Refs.use((refs) => refs.lookup(SummaryRef)).pipe(
    Effect.map(Option.map((el) => {
      if (!("getRootNode" in el)) return
      const root = el.getRootNode() as Document | ShadowRoot
      root.getElementById(id)?.focus()
    })),
    Effect.as(Component.noop)
  )
)

const EMAIL_RE = /^[^\s@]+@[^\s@]+$/

const allErrors = (state: State): ReadonlyArray<{ readonly path: string; readonly message: string }> => {
  const out: Array<{ path: string; message: string }> = []
  if (state.name.length === 0) out.push({ path: "name", message: "Enter a value" })
  if (state.email.length === 0) out.push({ path: "email", message: "Enter a value" })
  else if (!EMAIL_RE.test(state.email)) out.push({ path: "email", message: "Enter a valid email address" })
  if (state.tier !== "Standard" && state.tier !== "Priority") out.push({ path: "tier", message: "Choose an option" })
  if (state.contacts.length < 1) out.push({ path: "contacts", message: "Add at least 1" })
  for (const row of state.contacts) {
    if (row.name.length === 0) out.push({ path: `contacts.${row.key}.name`, message: "Enter a value" })
    if (row.phone.length === 0) out.push({ path: `contacts.${row.key}.phone`, message: "Enter a value" })
  }
  if (state.payoutTag !== "Card" && state.payoutTag !== "Transfer") {
    out.push({ path: "payout._tag", message: "Choose an option" })
  } else if (state.payoutTag === "Card" && state.holder.length === 0) {
    out.push({ path: "payout.holder", message: "Enter a value" })
  } else if (state.payoutTag === "Transfer" && state.iban.length === 0) {
    out.push({ path: "payout.iban", message: "Enter a value" })
  }
  return out
}

const visibleErrors = (state: State): ReadonlyArray<{ readonly path: string; readonly message: string }> => {
  const shown = new Set(state.shownPaths)
  const client = shown.size === 0 ? [] : allErrors(state).filter((error) => shown.has(error.path))
  return [...client, ...state.serverErrors]
}

const pruneAfterEdit = (state: State, editedPath: string): State => {
  const serverErrors = state.serverErrors.filter((error) => error.path !== editedPath && error.path !== "")
  if (state.shownPaths.length === 0) return { ...state, serverErrors }
  const current = new Set(allErrors(state).map((error) => error.path))
  const shownPaths = state.shownPaths.filter((path) => current.has(path))
  return { ...state, shownPaths, serverErrors }
}

const toCandidate = (state: State) => ({
  name: state.name,
  email: state.email,
  tier: state.tier,
  contacts: state.contacts.map(({ name, phone }) => ({ name, phone })),
  payout: state.payoutTag === "Card"
    ? { _tag: "Card", holder: state.holder }
    : state.payoutTag === "Transfer"
      ? { _tag: "Transfer", iban: state.iban }
      : undefined,
  notes: state.notes === "" ? null : state.notes
})

const fieldId = (path: string) => `manual-supplier-${path.replaceAll(".", "-")}`
const errorId = (path: string) => `${fieldId(path)}-error`

const labelFor = (state: State, path: string): string => {
  if (path === "name") return "Name"
  if (path === "email") return "Email"
  if (path === "tier") return "Tier"
  if (path === "contacts") return "Contacts"
  if (path === "payout._tag") return "Payout"
  if (path === "payout.holder") return "Holder"
  if (path === "payout.iban") return "IBAN"
  if (path === "notes") return "Notes"
  const match = /^contacts\.(\d+)\.(name|phone)$/.exec(path)
  if (match !== null) {
    const rowKey = Number(match[1])
    const index = state.contacts.findIndex((row) => row.key === rowKey)
    const field = match[2] === "name" ? "Name" : "Phone"
    return index >= 0 ? `Contact ${index + 1} ${field}` : field
  }
  return path
}

export const SupplierPage = Html.component({ name: "ManualSupplierPage", model: Model, message: Message }).make({
  init: () => ({
    name: initialSupplier.name,
    email: "",
    tier: "",
    contacts: initialSupplier.contacts.map((contact, index) => ({
      key: index,
      name: contact.name,
      phone: contact.phone
    })),
    nextKey: initialSupplier.contacts.length,
    payoutTag: "",
    holder: "",
    iban: "",
    notes: "",
    shownPaths: [],
    serverErrors: [],
    saving: false,
    status: "",
    saved: ""
  }),
  update: {
    ChangedName: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, name: value }, "name")),
    ChangedEmail: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, email: value }, "email")),
    ChangedTier: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, tier: value }, "tier")),
    ChangedContactName: ($, { key, value }) =>
      $.set(pruneAfterEdit({
        ...$.model,
        contacts: $.model.contacts.map((row) => row.key === key ? { ...row, name: value } : row)
      }, `contacts.${key}.name`)),
    ChangedContactPhone: ($, { key, value }) =>
      $.set(pruneAfterEdit({
        ...$.model,
        contacts: $.model.contacts.map((row) => row.key === key ? { ...row, phone: value } : row)
      }, `contacts.${key}.phone`)),
    AddedContact: ($) =>
      $.set(pruneAfterEdit({
        ...$.model,
        contacts: [...$.model.contacts, { key: $.model.nextKey, name: "", phone: "" }],
        nextKey: $.model.nextKey + 1
      }, "contacts")),
    RemovedContact: ($, { key }) => {
      const contacts = $.model.contacts.filter((row) => row.key !== key)
      const shownPaths = $.model.shownPaths.filter((path) => !path.startsWith(`contacts.${key}.`))
      return $.set({ ...$.model, contacts, shownPaths, status: `Row removed, ${contacts.length} left` })
    },
    ChangedPayoutTag: ($, { value }) =>
      $.set(pruneAfterEdit({
        ...$.model,
        payoutTag: value,
        shownPaths: $.model.shownPaths.filter((path) => !path.startsWith("payout."))
      }, "payout._tag")),
    ChangedHolder: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, holder: value }, "payout.holder")),
    ChangedIban: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, iban: value }, "payout.iban")),
    ChangedNotes: ($, { value }) => $.set(pruneAfterEdit({ ...$.model, notes: value }, "notes")),
    FocusedField: ($, { id }) => $.run(FocusById.make({ id })),
    Submitted: ($) => {
      if ($.model.saving) return $
      const errors = allErrors($.model)
      if (errors.length > 0) {
        return $.set({ ...$.model, shownPaths: errors.map((error) => error.path), serverErrors: [] })
          .run(HtmlCommand.focus(SummaryRef, () => Component.noop))
      }
      const decoded = Schema.decodeUnknownResult(Supplier)(toCandidate($.model))
      if (Result.isFailure(decoded)) {
        return $.set({ ...$.model, shownPaths: ["name"] }).run(HtmlCommand.focus(SummaryRef, () => Component.noop))
      }
      return $.set({ ...$.model, shownPaths: [], serverErrors: [], saving: true, status: "Saving…" }).run(
        HtmlCommand.focus(SubmitRef, () => Component.noop),
        Command.match(SaveSupplier.make({ supplier: decoded.success }), {
          onSuccess: (summary) => Message.Saved({ summary }),
          onFailure: ({ errors: rejected }) => Message.Refused({ errors: rejected })
        })
      )
    },
    Saved: ($, { summary }) => $.set({ ...$.model, saving: false, status: "", saved: summary }),
    Refused: ($, { errors }) =>
      $.set({ ...$.model, saving: false, status: "", serverErrors: errors })
        .run(HtmlCommand.focus(SummaryRef, () => Component.noop))
  },
  view: (h, state) => {
    const errors = visibleErrors(state)
    const errorOf = (path: string) => errors.find((error) => error.path === path)?.message

    const textField = (
      path: string,
      label: string,
      value: string,
      onInput: (next: string) => typeof Message.Type,
      options: { readonly type?: string; readonly optional?: boolean; readonly autocomplete?: string } = {}
    ) => {
      const id = fieldId(path)
      const errId = errorId(path)
      const message = errorOf(path)
      return h.div.key(path).children(
        h.label.attr("for", id).children(options.optional ? `${label} (optional)` : label),
        h.input
          .attrs({
            id,
            type: options.type ?? "text",
            autocomplete: options.autocomplete,
            "aria-invalid": message !== undefined ? "true" : undefined,
            "aria-describedby": message !== undefined ? errId : undefined
          })
          .value(value)
          .disabled(state.saving)
          .on("input", ({ value: next }) => onInput(next)),
        message === undefined ? null : h.p.attr("id", errId).children(message)
      )
    }

    const radioGroup = (
      path: string,
      legend: string,
      options: ReadonlyArray<string>,
      selected: string,
      onChange: (value: string) => typeof Message.Type
    ) => {
      const id = fieldId(path)
      const errId = errorId(path)
      const message = errorOf(path)
      return h.fieldset
        .attrs({
          id,
          role: "radiogroup",
          tabindex: "-1",
          "aria-invalid": message !== undefined ? "true" : undefined,
          "aria-describedby": message !== undefined ? errId : undefined
        })
        .disabled(state.saving)
        .children(
          h.legend(legend),
          ...options.map((option) =>
            h.label.key(option).children(
              h.input
                .attrs({ type: "radio", name: id, value: option })
                .checked(selected === option)
                .on("change", onChange(option)),
              option
            )
          ),
          message === undefined ? null : h.p.attr("id", errId).children(message)
        )
    }

    const contactsError = errorOf("contacts")
    const generalErrors = errors.filter((error) => error.path === "")
    const fieldErrors = errors.filter((error) => error.path !== "")

    return h.form
      .attr("novalidate", "")
      .on("submit", Message.Submitted(), { preventDefault: true })
      .children(
        textField("name", "Name", state.name, (value) => Message.ChangedName({ value })),
        textField("email", "Email", state.email, (value) => Message.ChangedEmail({ value }), {
          type: "email",
          autocomplete: "email"
        }),
        radioGroup("tier", "Tier", ["Standard", "Priority"], state.tier, (value) => Message.ChangedTier({ value })),
        ...state.contacts.map((contact, index) =>
          h.fieldset.key(String(contact.key)).children(
            h.legend(`Contact ${index + 1}`),
            textField(
              `contacts.${contact.key}.name`,
              "Name",
              contact.name,
              (value) => Message.ChangedContactName({ key: contact.key, value })
            ),
            textField(
              `contacts.${contact.key}.phone`,
              "Phone",
              contact.phone,
              (value) => Message.ChangedContactPhone({ key: contact.key, value })
            ),
            h.button
              .attr("type", "button")
              .disabled(state.saving)
              .on("click", Message.RemovedContact({ key: contact.key }))
              .children("Remove")
          )
        ),
        contactsError === undefined ? null : h.p.attr("id", errorId("contacts")).children(contactsError),
        h.button
          .attrs({ type: "button", id: fieldId("contacts") })
          .disabled(state.saving)
          .on("click", Message.AddedContact())
          .children("Add another"),
        radioGroup(
          "payout._tag",
          "Payout",
          ["Card", "Transfer"],
          state.payoutTag,
          (value) => Message.ChangedPayoutTag({ value })
        ),
        state.payoutTag === "Card"
          ? textField("payout.holder", "Holder", state.holder, (value) => Message.ChangedHolder({ value }))
          : state.payoutTag === "Transfer"
            ? textField("payout.iban", "IBAN", state.iban, (value) => Message.ChangedIban({ value }))
            : null,
        textField("notes", "Notes", state.notes, (value) => Message.ChangedNotes({ value }), { optional: true }),
        h.div
          .ref(SummaryRef)
          .attrs({ tabindex: "-1", role: "alert", "aria-live": "polite" })
          .children(
            errors.length === 0
              ? null
              : h.div(
                  h.p("The form includes errors"),
                  ...generalErrors.map((error, index) => h.p.key(`general-${index}`).children(error.message)),
                  fieldErrors.length === 0
                    ? null
                    : h.ul(
                        ...fieldErrors.map((error) =>
                          h.li.key(error.path).children(
                            h.a
                              .attr("href", `#${fieldId(error.path)}`)
                              .on("click", Message.FocusedField({ id: fieldId(error.path) }), { preventDefault: true })
                              .children(labelFor(state, error.path)),
                            " ",
                            error.message
                          )
                        )
                      )
                )
          ),
        h.button
          .ref(SubmitRef)
          .attrs({ type: "submit", "aria-disabled": state.saving ? "true" : undefined })
          .children("Save"),
        h.p.attr("role", "status").children(state.status),
        state.saved === "" ? null : h.p(state.saved)
      )
  }
})
