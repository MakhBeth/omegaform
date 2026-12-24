import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Person = Schema.Struct({
  name: Schema.NonEmptyString,
  phones: Schema.Array(Schema.Struct({ number: Schema.NonEmptyString }))
})

const Team = Schema.Struct({
  people: Schema.Array(Person).check(Schema.isMinLength(2), Schema.isMaxLength(5))
})

const Profile = Schema.Struct({
  links: Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1))
})

const TeamForm = OmegaForm.init().make("TeamForm", Team)

const ProfileForm = OmegaForm.init({
  trans: {
    "validation.rows.minLength": ({ missing }) => missing === 1 ? "Add a link to your work" : `Add ${missing} links`
  }
}).make("ProfileForm", Profile)

const Message = UiSchema.TaggedEnum({ Saved: { value: Schema.Unknown } })

const page = { model: Schema.String, message: Message } as const
const base = {
  init: () => "",
  update: (_: { readonly model: string }, { value }: typeof Message.Type) => JSON.stringify(value)
} as const

export const TeamPage = Html.component({ name: "TeamPage", ...page }).make({
  ...base,
  view: (h, saved) =>
    TeamForm.Form(h, {
      props: { initial: { people: [{ name: "Ada", phones: [{ number: "555 0100" }] }] } },
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ array, root, submit, values }) => {
        const people = array("people")
        return root(h.form).children(
          people.rows.map((person) => {
            const name = values.people?.[person.index]?.name
            const phones = array(`${person.path}.phones`)
            return person.root(h.fieldset).children(
              person.title(h.legend).children(`Person ${person.index + 1}`, name ? `: ${name}` : ""),
              TeamForm.Input(h, `${person.path}.name`),
              phones.rows.map((phone) =>
                phone.root(h.fieldset).children(
                  phone.title(h.legend).children(`Phone ${phone.index + 1}`),
                  TeamForm.Input(h, `${phone.path}.number`),
                  phone.remove(h.button).children("Remove")
                )
              ),
              phones.add(h.button).children("Add a phone"),
              person.remove(h.button).children("Remove")
            )
          }),
          people.error(h.p),
          people.add(h.button).children("Add another person"),
          TeamForm.Errors(h),
          submit(h.button).children("Save"),
          TeamForm.Status(h),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
      }
    })
})

export const ProfilePage = Html.component({ name: "ProfilePage", ...page }).make({
  ...base,
  view: (h, saved) =>
    ProfileForm.Form(h, {
      onEmit: { Submitted: ({ value }) => Message.Saved({ value }) },
      view: ({ array, root, submit }) => {
        const links = array("links")
        return root(h.form).children(
          links.rows.map((link) =>
            link.root(h.div).children(
              link.title(h.h3).children(`Link ${link.index + 1}`),
              ProfileForm.Input(h, link.path, { label: "Address of the page" }),
              link.remove(h.button).children("Remove")
            )
          ),
          links.error(h.p),
          links.add(h.button).children("Add a link"),
          ProfileForm.Errors(h),
          submit(h.button).children("Save"),
          ProfileForm.Status(h),
          saved === "" ? null : h.p(`Saved: ${saved}`)
        )
      }
    })
})
