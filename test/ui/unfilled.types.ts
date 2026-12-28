// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Schema } from "effect"
import { OmegaForm } from "../../src/index.ts"

const Phone = Schema.Struct({ number: Schema.String })
const Team = Schema.Struct({
  title: Schema.String,
  links: Schema.Array(Schema.String),
  mixed: Schema.Array(Schema.Union([Schema.String, Phone])),
  nothing: Schema.Array(Schema.Null),
  answer: Schema.Union([
    Schema.TaggedStruct("Texts", { data: Schema.Array(Schema.String) }),
    Schema.TaggedStruct("Pair", { data: Schema.Tuple([Phone, Phone]) })
  ]),
  pair: Schema.Tuple([Phone, Phone]),
  office: Schema.Struct({ desks: Schema.Array(Phone) }),
  people: Schema.NullOr(Schema.Array(Schema.Struct({ name: Schema.String, phones: Schema.Array(Phone) })))
})

OmegaForm.make("All", Team, { omitUnfilledRows: "all" })
OmegaForm.make("Named", Team, { omitUnfilledRows: ["people", "people.phones", "office.desks"] })

// @ts-expect-error a name with a typo
OmegaForm.make("Typo", Team, { omitUnfilledRows: ["poeple"] })
// @ts-expect-error a field, and not a list
OmegaForm.make("Field", Team, { omitUnfilledRows: ["people.name"] })
// @ts-expect-error a list of texts has no rows of fields
OmegaForm.make("Texts", Team, { omitUnfilledRows: ["links"] })
// @ts-expect-error a tuple keeps its positions
OmegaForm.make("Tuple", Team, { omitUnfilledRows: ["pair"] })
// @ts-expect-error names have no row numbers
OmegaForm.make("Number", Team, { omitUnfilledRows: ["people.0.phones"] })
// @ts-expect-error a row that can be a text
OmegaForm.make("Mixed", Team, { omitUnfilledRows: ["mixed"] })
// @ts-expect-error rows that are always null
OmegaForm.make("Nothing", Team, { omitUnfilledRows: ["nothing"] })
// @ts-expect-error a list of texts in one branch, a tuple in the other
OmegaForm.make("Branches", Team, { omitUnfilledRows: ["answer.data"] })
