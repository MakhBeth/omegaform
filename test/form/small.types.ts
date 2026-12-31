// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import * as Form from "../../src/form/form.ts"
import * as Input from "../../src/form/input.ts"
import * as Messages from "../../src/form/messages.ts"
import * as Rows from "../../src/form/rows.ts"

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
