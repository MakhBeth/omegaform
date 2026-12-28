import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Team = Schema.Struct({
  people: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, email: Schema.NonEmptyString }))
})

const initial = { people: [{ name: "Ada", email: "ada@example.com" }, {}, {}] }

const StrictForm = OmegaForm.make("StrictForm", Team)

const LeaveOutForm = OmegaForm.make("LeaveOutForm", Team, { omitUnfilledRows: "all" })

const Message = UiSchema.TaggedEnum({
  SavedStrict: { value: Schema.Unknown },
  SavedLeaveOut: { value: Schema.Unknown }
})

export const UnfilledPage = Html.component({
  name: "UnfilledPage",
  model: Schema.Struct({ strict: Schema.String, leaveOut: Schema.String }),
  message: Message
}).make({
  init: () => ({ strict: "", leaveOut: "" }),
  update: {
    SavedStrict: ($, { value }) => $.evolve({ strict: JSON.stringify(value) }),
    SavedLeaveOut: ($, { value }) => $.evolve({ leaveOut: JSON.stringify(value) })
  },
  view: (h, { leaveOut, strict }) =>
    h.div.attr("class", "compare").children(
      h.section(
        h.h2("Without omitUnfilledRows"),
        StrictForm.Form(h, {
          props: { initial },
          onEmit: { Submitted: ({ value }) => Message.SavedStrict({ value }) },
          view: ({ reset, root, submit }) =>
            root(h.form).children(
              StrictForm.AutoGen(h),
              StrictForm.Errors(h),
              submit(h.button).children("Save"),
              reset(h.button.attr("class", "secondary")).children("Start again"),
              StrictForm.Status(h),
              strict === "" ? null : h.p(`Saved: ${strict}`)
            )
        })
      ),
      h.section(
        h.h2("With omitUnfilledRows: \"all\""),
        LeaveOutForm.Form(h, {
          props: { initial },
          onEmit: { Submitted: ({ value }) => Message.SavedLeaveOut({ value }) },
          view: ({ reset, root, submit }) =>
            root(h.form).children(
              LeaveOutForm.AutoGen(h),
              LeaveOutForm.Errors(h),
              submit(h.button).children("Save"),
              reset(h.button.attr("class", "secondary")).children("Start again"),
              LeaveOutForm.Status(h),
              leaveOut === "" ? null : h.p(`Saved: ${leaveOut}`)
            )
        })
      )
    )
})
