import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Profile = Schema.Struct({
  postcode: Schema.NonEmptyString,
  email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/)).annotate({ format: "email" }),
  password: Schema.Redacted(Schema.String.check(Schema.isMinLength(8))),
  bio: Schema.String,
  phone: Schema.String,
  website: Schema.String,
  search: Schema.String,
  color: Schema.String
})

const { make } = OmegaForm.init()

const ProfileForm = make("ProfileForm", Profile)

const Message = UiSchema.TaggedEnum({ Saved: { postcode: Schema.String } })

export const ProfilePage = Html.component({ name: "ProfilePage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { postcode }) => postcode,
  view: (h, saved) =>
    ProfileForm.Form(h, {
      props: { initial: { color: "#2f6fed" } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ postcode: value.postcode }) },
      view: (form) =>
        form.root(h.form).children(
          ProfileForm.Input(h, "postcode", { attrs: { autocomplete: "postal-code" } }),
          ProfileForm.Input(h, "email"),
          // `Redacted` keeps the submitted value out of logs, `kind` hides what people type: neither implies the other.
          ProfileForm.Input(h, "password", {
            kind: "password",
            hint: "At least 8 characters",
            attrs: { autocomplete: "new-password" }
          }),
          // The only kind here that draws another element, a textarea.
          ProfileForm.Input(h, "bio", { kind: "text" }),
          // Built in, and shorthand for attributes: `tel` is `attrs: { type: "tel", autocomplete: "tel" }`.
          // They validate nothing, the schema does: `website` takes any string. `inputs` in `init` replaces them.
          ProfileForm.Input(h, "phone", { kind: "tel" }),
          ProfileForm.Input(h, "website", { kind: "url" }),
          ProfileForm.Input(h, "search", { kind: "search" }),
          ProfileForm.Input(h, "color", { kind: "color" }),
          ProfileForm.Errors(h),
          form.submit(h.button).children("Save"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
