import * as Form from "@omega-effect/form/Form"
import * as Input from "@omega-effect/form/Input"
import { Schema } from "effect"

export const NameForm = Form.make("NameForm", Schema.Struct({ name: Schema.String }))

const text = Input.text(NameForm, { required: true })
export type Kept = typeof wide
const wide = Input.withDefaults(text, { attrs: { class: "wide" } })
