import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

// The smallest form the design rests on: a headless provider generated from a
// Schema, and a reader that writes into it. Test support, not product code.

type StringRecord = Readonly<Record<string, string>>

const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path: Schema.String, value: Schema.String },
  SubmittedForm: {}
})

const InputMessage = UiSchema.TaggedEnum({
  Typed: { value: Schema.String }
})

export const makeForm = <const Name extends string, T, E extends StringRecord>(
  name: Name,
  schema: Schema.Codec<T, E>
) => {
  const decode = Schema.decodeUnknownOption(schema)
  const Events = UiSchema.TaggedEnum({ Submitted: { value: Schema.toType(schema) } })

  const Form = Html.component({
    name,
    model: Schema.Struct({ draft: Schema.Record(Schema.String, Schema.String) }),
    message: FormMessage,
    events: Events,
    shares: {
      value: ({ model }) => ({ draft: model.draft }),
      receives: ["ChangedField"],
      collects: { schema: Schema.Struct({ path: Schema.String, id: Schema.String }) }
    },
    restore: false
  }).make({
    init: () => ({ draft: {} }),
    update: ($, message) =>
      FormMessage.match(message, {
        ChangedField: ({ path, value }) => ({ draft: { ...$.model.draft, [path]: value } }),
        SubmittedForm: () =>
          Option.match(decode($.model.draft), {
            onNone: () => $.model,
            onSome: (value) => $.emit(Events.Submitted({ value }))
          })
      }),
    parts: (p) => ({
      fields: p.collected,
      root: p.part("form", (b) => b.attr("novalidate", "").on("submit", FormMessage.SubmittedForm()))
    })
  })

  const Input = Html.component({
    name: `${name}Input`,
    props: Schema.Struct({ path: Schema.String }),
    model: Schema.Null,
    message: InputMessage,
    reads: {
      form: {
        provider: Form,
        report: (_model, props, id) => ({ path: props.path, id: id("control") })
      }
    }
  }).make({
    init: () => null,
    update: ($, { value }) => $.send(Form, FormMessage.ChangedField({ path: $.props.path, value })),
    view: (h) =>
      h.input
        .attrs({ id: h.id("control"), "aria-label": h.props.path })
        .value(h.reads.form.draft[h.props.path] ?? "")
        .on("input", ({ value }) => InputMessage.Typed({ value }))
  })

  return { Form, Input, Events }
}
