import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Path } from "../core/path.ts"
import type { Holds } from "../core/shape.ts"
import { controlAttrs, guides } from "./field.ts"
import { FormMessage, type Made } from "./form.ts"

const InputMessage = UiSchema.TaggedEnum({
  Typed: { value: Schema.String },
  Left: {}
})

export interface InputOptions {
  readonly label?: string
  /** Only marks the field: the schema decides what is valid. */
  readonly required?: boolean
  readonly validateOnBlur?: boolean
}

export const inputFor = <const Name extends string, T, E, A, R>(
  name: Name,
  { Form, readField }: Made<Name, T, E, A, R>
) => {
  const Input = Html.component({
    name: `${name}Input`,
    props: Schema.Struct({
      path: Schema.String,
      label: Schema.optional(Schema.String),
      required: Schema.optional(Schema.Boolean),
      validateOnBlur: Schema.optional(Schema.Boolean)
    }),
    model: Schema.Null,
    message: InputMessage,
    reads: {
      form: {
        provider: Form,
        report: (_model, { label, path }, id) => ({ _tag: "Field", path, label, id: id("control") })
      }
    }
  }).make({
    init: () => null,
    update: {
      Typed: ($, { value }) => $.send(Form, FormMessage.ChangedField({ path: $.props.path, value })),
      Left: ($) => $.send(Form, FormMessage.LeftField({ path: $.props.path }))
    },
    view: (h) => {
      const { path, validateOnBlur, ...overrides } = h.props
      const { form } = h.reads
      const field = readField(form, path, overrides)
      const ids = { id: h.id("control"), errorId: h.id("error") }
      const [error] = field.errors
      const control = h.input
        .attrs(controlAttrs(field, ids, path))
        .disabled(form.saving)
        .value(field.value)
        .on("input", ({ value }) => InputMessage.Typed({ value }))
      return h.div(
        h.label.attr("for", ids.id).children(
          field.label,
          field.required ? null : ` (${form.trans?.("form.optional") ?? "optional"})`
        ),
        guides(path, validateOnBlur) ? control.on("blur", InputMessage.Left()) : control,
        error === undefined ? null : h.p.attr("id", ids.errorId).children(error)
      )
    }
  })

  return <M, const P extends Path<E>>(h: Html.H<M>, path: P & Holds<E, P, string>, options: InputOptions = {}) =>
    Input(h, { key: path, props: { path, ...options } })
}
