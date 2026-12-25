import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Invite = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  role: Schema.Literals(["Member", "Admin"]),
  note: Schema.NullOr(Schema.String)
})

export class SaveInvite extends Command.Service<SaveInvite>()("SaveInvite", {
  args: { invite: Schema.toType(Invite) },
  success: Schema.String,
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(({ invite }) =>
    (invite.email === "taken@example.com"
      ? Effect.fail(
          new OmegaForm.Rejected({
            errors: [{ path: "email", message: `${invite.email} is already on the team` }]
          })
        )
      : Effect.succeed(`${invite.name} (${invite.role})`)
    ).pipe(Effect.delay("600 millis"))
  )
}

const InviteForm = OmegaForm.init().make("InviteForm", Invite, {
  save: (invite) => SaveInvite.make({ invite })
})

const Message = UiSchema.TaggedEnum({ Attempted: {}, Sent: { summary: Schema.String } })

export const InvitePage = Html.component({ name: "InvitePage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: {
    Attempted: () => "",
    Sent: (_, { summary }) => summary
  },
  view: (h, sent) =>
    InviteForm.Form(h, {
      props: { initial: { name: "Ada" } },
      onEmit: { Submitted: ({ value }) => Message.Sent({ summary: value }) },
      view: ({ root, submit }) =>
        root(h.form).on("submit", Message.Attempted()).children(
          InviteForm.AutoGen(h),
          InviteForm.Errors(h),
          submit(h.button).children("Send invite"),
          InviteForm.Status(h),
          h.p.attr("role", "status").children(sent === "" ? null : `Invited ${sent}`)
        )
    })
})
