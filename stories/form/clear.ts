import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"

const Ticket = Schema.Struct({
  title: Schema.NonEmptyString,
  priority: Schema.NonEmptyString.pipe(Schema.withConstructorDefault(Effect.succeed("Medium")))
})

const TicketForm = OmegaForm.make("TicketForm", Ticket)

const Message = UiSchema.TaggedEnum({ Created: { title: Schema.String } })

export const TicketPage = Html.component({ name: "TicketPage", model: Schema.String, message: Message }).make({
  init: () => "",
  update: (_, { title }) => title,
  view: (h, created) =>
    TicketForm.Form(h, {
      props: { initial: { title: "Copy of: broken link", priority: "High" } },
      onEmit: { Submitted: ({ value }) => Message.Created({ title: value.title }) },
      view: ({ clear, root, submit }) =>
        root(h.form).children(
          TicketForm.Input(h, "title"),
          TicketForm.Input(h, "priority"),
          TicketForm.Errors(h),
          submit(h.button).children("Create ticket"),
          // Goes to the defaults of the schema, so priority becomes Medium. `reset` would go back to `initial`.
          clear(h.button.attr("class", "secondary")).children("Start a new ticket"),
          created === "" ? null : h.p(`Created: ${created}`)
        )
    })
})
