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

const form = OmegaForm.init()

const ProfileForm = form.make("ProfileForm", Profile)

const Message = UiSchema.TaggedEnum({ Saved: { postcode: Schema.String } })

export const ProfilePage = Html.component({ name: "ProfilePage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { postcode }) => postcode,
  view: (h, saved) =>
    ProfileForm.Form(h, {
      props: { initial: { color: "#2f6fed" } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ postcode: value.postcode }) },
      view: ({ root, submit }) =>
        root(h.form).children(
          ProfileForm.Input(h, "postcode", {
            tip: "attrs: { autocomplete: \"postal-code\" }. The browser offers the postcode it knows.",
            attrs: { autocomplete: "postal-code" }
          }),
          ProfileForm.Input(h, "email", {
            tip: "No kind: the email format in the schema picks it. Phones show a keyboard with @."
          }),
          ProfileForm.Input(h, "password", {
            kind: "password",
            hint: "At least 8 characters",
            tip: "The kind hides them, Redacted in the schema keeps the sent value out of logs.",
            attrs: { autocomplete: "new-password" }
          }),
          ProfileForm.Input(h, "bio", { kind: "textarea", tip: "Several lines: Enter starts a new one." }),
          // The next four are built in, and shorthand for `attrs`. `inputs` in `init` replaces them.
          ProfileForm.Input(h, "phone", {
            kind: "tel",
            tip: "Phone keypad and autofill, the same as attrs: { type: \"tel\", autocomplete: \"tel\" }."
          }),
          ProfileForm.Input(h, "website", {
            kind: "url",
            tip: "Keyboard with / and autofill. It accepts any text: only the schema validates."
          }),
          ProfileForm.Input(h, "search", {
            kind: "search",
            tip: "Some keyboards show a Search key, some browsers an × that empties the field."
          }),
          ProfileForm.Input(h, "color", { kind: "color", tip: "The color picker of the browser." }),
          ProfileForm.Errors(h),
          submit(h.button).children("Save"),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
    })
})
