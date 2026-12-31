import * as Form from "@omega-effect/form/Form"
import * as Input from "@omega-effect/form/Input"
import * as Messages from "@omega-effect/form/Messages"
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
  Form.withSecrets
)

export const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.String, people: Schema.Array(Schema.String) })).pipe(
  Form.withMessages(Messages.english)
)

const text = Input.text(NameForm, { required: true })
export type Kept = typeof wide
const wide = Input.withDefaults(text, { attrs: { class: "wide" } })

export type People = typeof people
const people = Rows.make("people")
