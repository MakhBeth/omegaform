// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import * as Form from "../../src/form/form.ts"
import * as Input from "../../src/form/input.ts"
import * as Messages from "../../src/form/messages.ts"
import * as Rows from "../../src/form/rows.ts"
import * as Public from "../../src/Form.ts"
import { withQuestion } from "../../src/form/question.ts"
import { Command } from "effect/ui"

const Team = Schema.Struct({
  name: Schema.String,
  since: Schema.DateFromString,
  people: Schema.Array(Schema.Struct({ name: Schema.String, phones: Schema.Array(Schema.String) })),
  pair: Schema.Tuple([Schema.String, Schema.String])
})
const Untold = Form.make("Team", Team)
const TeamForm = Messages.withMessages(Untold, Messages.english)

Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    // @ts-expect-error a form without texts can't say what is wrong
    Untold(h, { view: () => null })
    return TeamForm(h, {
      view: (form) => {
        const people = Rows.make(form, "people")
        Rows.make(form)("people")
        Rows.make("people")(form)
        // @ts-expect-error a text
        Rows.make(form, "name")
        // @ts-expect-error a list of two, always
        Rows.make(form, "pair")
        // @ts-expect-error no such field
        Rows.make("nope")(form)
        // @ts-expect-error only the form in its view has rows
        Rows.make(TeamForm, "people")
        // @ts-expect-error a date isn't plain text
        Input.text(form, "since")
        return form.root(h.form).children(
          people.rows.map((person) =>
            person.root(h.div).children(
              Input.text(form, `${person.path}.name`),
              Rows.make(form, `${person.path}.phones`).rows.map(({ path, root }) => root(h.div).children(Input.text(form, path)))
            )
          )
        )
      }
    })
  }
})

class SaveTeam extends Command.Service<SaveTeam>()("SaveTeam", {
  success: Schema.Struct({ id: Schema.Finite }),
  error: Public.Rejected
}) {}

export const SavedTeam = TeamForm.pipe(
  Public.withSave((team) => {
    const since: Date = team.since
    // @ts-expect-error no such field
    void team.nope
    return since.getTime() > 0 ? SaveTeam.make() : SaveTeam.make()
  }),
  Public.withFollowInitial((answer, sent) => ({ name: `${answer.id} ${sent.name}` }))
)
// The texts may come last.
const Late = Public.withMessages(Public.withSave(Untold, () => SaveTeam.make()), Messages.english)
const [Posting, Asking] = [Public.withPosts(TeamForm), withQuestion(TeamForm)]

Public.write(TeamForm, "name", "Ada")
// @ts-expect-error a text
Public.write(TeamForm, "name", 3)
// @ts-expect-error no such field
Public.write(TeamForm, "nope", "Ada")

Public.withFollowInitial(TeamForm, () => undefined)
// @ts-expect-error not a field of the form
Public.withFollowInitial(TeamForm, () => ({ name: 1 }))

Html.component({ name: "Page", model: Schema.Null, message: Schema.Finite }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(
    SavedTeam(h, {
      onEmit: { Submitted: ({ value }) => value.id },
      view: (form) => {
        // @ts-expect-error `Rows` gives them
        void form.array
        // @ts-expect-error `Form.isValid(form)` tells it
        void form.isValid
        // @ts-expect-error `Form.reset(form)` makes it
        void form.reset
        return form.root(h.form).children(Public.reset(form)(h.button), String(Public.isValid(form)), form.values.name)
      }
    }),
    Late(h, { onEmit: { Submitted: ({ value }) => value.id }, view: ({ root }) => root(h.form) }),
    Posting(h, { props: { from: undefined, initial: { name: "Ada" } }, view: ({ root }) => root(h.form) }),
    Asking(h, { props: { askBeforeLeaving: false }, view: ({ root }) => root(h.form) }),
    // @ts-expect-error without `withPosts` nobody reads it
    TeamForm(h, { props: { from: undefined }, view: ({ root }) => root(h.form) }),
    // @ts-expect-error without `withQuestion` nobody asks
    TeamForm(h, { props: { askBeforeLeaving: false }, view: ({ root }) => root(h.form) }),
    // @ts-expect-error the texts come from `withMessages`
    TeamForm(h, { props: { trans: {} }, view: ({ root }) => root(h.form) })
  )
})
