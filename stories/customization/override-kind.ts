import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { form } from "./override-form.ts"

const Notifications = Schema.Struct({
  email: Schema.NonEmptyString.annotate({ format: "email" }),
  digest: Schema.Boolean,
  alerts: Schema.Boolean
})

const NotificationsForm = form.make("NotificationsForm", Notifications)

const Message = UiSchema.TaggedEnum({ Saved: { value: Notifications } })

const stateOf = (on: boolean) => on ? "on" : "off"

export const NotificationsPage = Html.component({
  name: "NotificationsPage",
  model: Schema.String,
  message: Message
}).make({
  init: () => "",
  update: (_, { value }) =>
    `Saved for ${value.email}: digest ${stateOf(value.digest)}, alerts ${stateOf(value.alerts)}`,
  view: (h, saved) =>
    NotificationsForm.Form(h, {
      props: { initial: { email: "ada@example.com", digest: false, alerts: true } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          NotificationsForm.Input(h, "email"),
          NotificationsForm.Input(h, "digest", { label: "Weekly digest", hint: "Sent every Monday morning" }),
          NotificationsForm.Input(h, "alerts", { label: "Security alerts" }),
          NotificationsForm.Errors(h),
          submit(h.button).children("Save notifications"),
          saved === "" ? null : h.p.attr("role", "status").children(saved)
        )
    })
})
