import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
import * as Form from "../../src/Form.ts"

export const Signup = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" })
})

export class SaveSignup extends Command.Service<SaveSignup>()("SaveSignup", {
  args: { signup: Schema.toType(Signup) },
  success: Schema.String,
  error: Form.Rejected
}) {
  // It stands in for your server.
  static readonly layer = this.toLayer(({ signup }) => Effect.succeed(signup.name).pipe(Effect.delay("1 second")))
}
