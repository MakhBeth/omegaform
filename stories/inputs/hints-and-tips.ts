import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Account = Schema.Struct({
  username: Schema.String.check(Schema.isPattern(/^[a-z0-9]+$/)),
  password: Schema.Redacted(Schema.String.check(Schema.isMinLength(14)))
})

const form = OmegaForm.init()

const AccountForm = form.make("AccountForm", Account)

const Message = UiSchema.TaggedEnum({ Created: { username: Schema.String } })

export const AccountPage = Html.component({ name: "AccountPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { username }) => username,
  view: (h, created) =>
    AccountForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Created({ username: value.username }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          // A hint is what the schema asks for: above the control, read before filling it in.
          // A tip is advice that people can ignore: below the control, out of the way.
          AccountForm.Input(h, "username", {
            hint: "Lowercase letters and numbers only",
            tip: "Pick one you are happy to show: it appears next to your comments."
          }),
          AccountForm.Input(h, "password", {
            kind: "password",
            hint: "At least 14 characters",
            tip: "Three random words are strong and easy to remember.",
            attrs: { autocomplete: "new-password" }
          }),
          AccountForm.Errors(h),
          submit(h.button).children("Create account"),
          created === "" ? null : h.p(`Created: ${created}`)
        )
    })
})
