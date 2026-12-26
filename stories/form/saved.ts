import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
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

export const ProfilePage = Html.component({ name: "ProfilePage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ProfileForm.Form(h, {
      props: { initial: { name: "Ada", city: "London" } },
      view: ({ isDirty, root, submit }) =>
        root(h.form).children(
          ProfileForm.Input(h, "name"),
          ProfileForm.Input(h, "city"),
          ProfileForm.Errors(h),
          submit(h.button).children("Save"),
          ProfileForm.Status(h),
          h.p(isDirty ? "Unsaved changes" : "Everything is saved")
        )
    })
})
