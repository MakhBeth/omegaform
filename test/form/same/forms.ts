import type { Schema } from "effect"
import * as Form from "../../../src/form/form.ts"
import * as Messages from "../../../src/form/messages.ts"

/** The tests of step 1 name no texts. */
export const make = <const Name extends string, T, E>(name: Name, schema: Schema.Codec<T, E>) =>
  Messages.withMessages(Form.make(name, schema), Messages.english)
