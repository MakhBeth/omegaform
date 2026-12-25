import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { form } from "./form.ts"

const Preferences = Schema.Struct({
  digest: Schema.Boolean,
  alerts: Schema.Boolean,
  marketing: Schema.Boolean
})

const PreferencesForm = form.make("PreferencesForm", Preferences)

const Message = UiSchema.TaggedEnum({ Saved: { value: Preferences } })

const stateOf = (on: boolean) => on ? "on" : "off"

export const PreferencesPage = Html.component({
  name: "PreferencesPage",
  model: Schema.String,
  message: Message
}).make({
  init: () => "",
  update: (_, { value }) =>
    `Saved: digest ${stateOf(value.digest)}, alerts ${stateOf(value.alerts)}, marketing ${stateOf(value.marketing)}`,
  view: (h, saved) =>
    PreferencesForm.Form(h, {
      props: { initial: { digest: false, alerts: true, marketing: false } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          PreferencesForm.Input(h, "digest", {
            kind: "switch",
            label: "Weekly digest",
            hint: "Sent every Monday morning"
          }),
          PreferencesForm.Input(h, "alerts", { kind: "switch", label: "Security alerts" }),
          PreferencesForm.Input(h, "marketing", { label: "Product updates" }),
          PreferencesForm.Errors(h),
          submit(h.button).children("Save preferences"),
          saved === "" ? null : h.p.attr("role", "status").children(saved)
        )
    })
})
