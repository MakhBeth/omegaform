import * as Form from "@omega-effect/form/Form"
import * as Input from "@omega-effect/form/Input"
import * as Messages from "@omega-effect/form/Messages"
import { Schema } from "effect"

export const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.String })).pipe(
  Form.withMessages(Messages.english)
)

const text = Input.text(NameForm, { required: true })
export type Kept = typeof wide
const wide = Input.withDefaults(text, { attrs: { class: "wide" } })
