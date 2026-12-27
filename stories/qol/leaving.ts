import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Profile = Schema.Struct({
  name: Schema.NonEmptyString,
  city: Schema.NullOr(Schema.String)
})

export class SaveProfile extends Command.Service<SaveProfile>()("SaveProfile", {
  args: { profile: Schema.toType(Profile) },
  error: OmegaForm.Rejected
}) {
  static readonly layer = this.toLayer(() => Effect.sleep("1 second"))
}

const form = OmegaForm.init()

const ProfileForm = form.make("ProfileForm", Profile, { save: (profile) => SaveProfile.make({ profile }) })

const Message = UiSchema.TaggedEnum({ ClickedEdit: {}, ClickedClose: {}, Closed: {}, Stayed: {} })

export const ProfilePage = Html.component({
  name: "ProfilePage",
  model: Schema.Literals(["closed", "open", "closing"]),
  message: Message
}).make({
  init: () => "open",
  update: {
    ClickedEdit: () => "open",
    ClickedClose: () => "closing",
    Closed: () => "closed",
    Stayed: () => "open"
  },
  view: (h, panel) => {
    if (panel === "closed") return h.button.attr("class", "button").on("click", Message.ClickedEdit()).children("Edit the profile")
    return OmegaForm.Leaving(h, {
      props: { closing: panel === "closing" },
      onEmit: { Closed: () => Message.Closed(), Stayed: () => Message.Stayed() },
      view: ({ asking, discard, question, stay }) =>
        h.section.attr("class", "panel").children(
          h.header(
            h.h2("Profile"),
            h.button.attr("class", "button").on("click", Message.ClickedClose()).children("Close")
          ),
          ProfileForm.Form(h, {
            props: { initial: { name: "Ada", city: "London" } },
            view: ({ root, submit }) =>
              root(h.form).children(
                ProfileForm.Input(h, "name"),
                ProfileForm.Input(h, "city"),
                ProfileForm.Errors(h),
                submit(h.button).children("Save"),
                ProfileForm.Status(h)
              )
          }),
          question(h.div.attr("role", "alert")).children(
            asking
              ? h.div.attr("class", "question").children(
                  h.p("Your changes aren't saved."),
                  stay(h.button.attr("class", "button")).children("Keep editing"),
                  discard(h.button.attr("class", "button danger")).children("Discard changes")
                )
              : null
          )
        )
    })
  }
})
