import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import type { Path } from "../core/path.ts"
import type { Holds } from "../core/shape.ts"
import { controlAttrs, guides } from "./field.ts"
import { FormMessage, type Made } from "./form.ts"

const ControlMessage = UiSchema.TaggedEnum({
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
  // Every edit renders every reader of the form: the field gets plain props, so only a changed one draws again.
  const Control = Html.component({
    name: `${name}Control`,
    props: Schema.Struct({
      path: Schema.String,
      id: Schema.String,
      errorId: Schema.String,
      value: Schema.String,
      label: Schema.String,
      required: Schema.Boolean,
      optional: Schema.UndefinedOr(Schema.String),
      error: Schema.UndefinedOr(Schema.String),
      saving: Schema.Boolean,
      guides: Schema.Boolean
    }),
    model: Schema.Null,
    message: ControlMessage
  }).make({
    init: () => null,
    update: {
      Typed: ($, { value }) => $.send(Form, FormMessage.ChangedField({ path: $.props.path, value })),
      Left: ($) => $.send(Form, FormMessage.LeftField({ path: $.props.path }))
    },
    view: (h) => {
      const { error, errorId, id, label, optional, path, required, saving, value } = h.props
      const control = h.input
        .attrs(controlAttrs({ invalid: error !== undefined, required }, { id, errorId }, path))
        .disabled(saving)
        .value(value)
        .on("input", ({ value }) => ControlMessage.Typed({ value }))
      return h.div(
        h.label.attr("for", id).children(label, optional === undefined ? null : ` (${optional})`),
        h.props.guides ? control.on("blur", ControlMessage.Left()) : control,
        error === undefined ? null : h.p.attr("id", errorId).children(error)
      )
    }
  })

  const Input = Html.component({
    name: `${name}Input`,
    props: Schema.Struct({
      path: Schema.String,
      label: Schema.optional(Schema.String),
      required: Schema.optional(Schema.Boolean),
      validateOnBlur: Schema.optional(Schema.Boolean)
    }),
    model: Schema.Null,
    message: Schema.Never,
    reads: {
      form: {
        provider: Form,
        report: (_model, { label, path }, id) => ({ _tag: "Field", path, label, id: id("control") })
      }
    }
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { path, validateOnBlur, ...overrides } = h.props
      const { form } = h.reads
      const field = readField(form, path, overrides)
      return Control(h, {
        props: {
          path,
          id: h.id("control"),
          errorId: h.id("error"),
          value: field.value,
          label: field.label,
          required: field.required,
          optional: field.required ? undefined : form.trans?.("form.optional") ?? "optional",
          error: field.errors[0],
          saving: form.saving,
          guides: guides(path, validateOnBlur)
        }
      })
    }
  })

  return <M, const P extends Path<E>>(h: Html.H<M>, path: P & Holds<E, P, string>, options: InputOptions = {}) =>
    Input(h, { key: path, props: { path, ...options } })
}
