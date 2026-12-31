import type { Schema } from "effect"
import * as Form from "../../src/Form.ts"
import * as Messages from "../../src/Messages.ts"

/** A form that says in English what is wrong. */
export const make = <const Name extends string, T, E>(name: Name, schema: Schema.Codec<T, E>) =>
  Form.withMessages(Form.make(name, schema), Messages.english)
