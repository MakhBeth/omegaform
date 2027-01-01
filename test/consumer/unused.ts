import * as AutoGen from "@omega-effect/form/AutoGen"
import * as Feedback from "@omega-effect/form/Feedback"
import * as Field from "@omega-effect/form/Field"
import * as Form from "@omega-effect/form/Form"
import * as Input from "@omega-effect/form/Input"
import * as Leaving from "@omega-effect/form/Leaving"
import * as Messages from "@omega-effect/form/Messages"
import * as Posted from "@omega-effect/form/Posted"
import * as Rows from "@omega-effect/form/Rows"
import { Schema } from "effect"
import { Command } from "effect/ui"

class SaveName extends Command.Service<SaveName>()("SaveName", {
  success: Schema.Struct({ id: Schema.Finite }),
  error: Form.Rejected
}) {}

// Declarations have to name the type of an exported form, whatever it takes.
export const SavedForm = Form.make("SavedForm", Schema.Struct({ name: Schema.String })).pipe(
  Form.withMessages(Messages.english),
  Form.withSave(() => SaveName.make()),
  Form.withFollowInitial(({ id }) => ({ name: String(id) })),
  Form.withPosts,
  Form.withHydration,
  Form.withSecrets,
  Form.withIds((path) => `name-${path}`),
  Leaving.withQuestion
)
export const read = (entries: Posted.Entries) => Posted.read(SavedForm, entries)

export const messages = Messages.make({ "general.fields.name": "Nome" }).pipe(
  Messages.orElse(Messages.english),
  Messages.nested("signup")
)
export type Owned = typeof Own
const Own = /* @__PURE__ */ AutoGen.withInputs({ radio: Input.select })

export const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.String, people: Schema.Array(Schema.String) })).pipe(
  Form.withMessages(Messages.english)
)

const text = Input.text(NameForm, { required: true })
export type Kept = typeof wide
const wide = Input.withDefaults(text, { attrs: { class: "wide" } })

export type People = typeof people
const people = Rows.make("people")

export type Drawn = readonly [typeof summary, typeof named]
const summary = () => Feedback.errors(NameForm)
const named = Field.make("name")
