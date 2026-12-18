import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { FormFocusInvalid } from "effect/ui/kit"
import { describe } from "../core/meta.ts"
import type { Path } from "../core/path.ts"
import {
  changeField,
  leaveField,
  decoderFor,
  resetSession,
  Session,
  startSession,
  trySubmit,
  visibleErrors
} from "../core/session.ts"
import type { Draft, Holds, Initial } from "../core/shape.ts"
import { isDirty } from "../core/state.ts"
import { validatorFor } from "../core/validate.ts"
import { controlAttrs, guides, fieldReaderFor, type Shared, type Texts } from "./field.ts"

const Errors = Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }))

/** What the server found wrong, by path. An empty path is about no field in particular. */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors
}) {}

/** The Command that saves a decoded value. The form shows what it is `Rejected` for. */
export type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">

export const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path: Schema.String, value: Schema.Unknown },
  LeftField: { path: Schema.String },
  SubmittedForm: {},
  ClickedReset: {},
  Saved: { result: Schema.Unknown },
  Refused: { errors: Errors }
})

const FormModel = Schema.Struct({
  session: Session,
  saving: Schema.Boolean,
  /** What the server said of the last submit. */
  rejected: Errors
})

const Root = Html.ref("OmegaForm", "form")
const SubmitButton = Html.ref("OmegaForm.submit", "button")

interface Focus {
  readonly form: HTMLFormElement
  readonly button: HTMLButtonElement
  readonly active: Element | null
}

/** Where the focus is, next to the form and its submit button. Nothing where there is no DOM, as in a test host. */
const withFocus = (act: (focus: Focus) => Effect.Effect<unknown, never, Renderer.Refs>) =>
  Renderer.Refs.use((refs) => Effect.all({ form: refs.lookup(Root), button: refs.lookup(SubmitButton) })).pipe(
    Effect.flatMap(({ button, form }) =>
      Option.isSome(form) && Option.isSome(button) && "ownerDocument" in button.value
        ? act({ form: form.value, button: button.value, active: button.value.ownerDocument.activeElement })
        : Effect.void
    ),
    Effect.as(Component.noop)
  )

/** The browser drops the focus of a field it disables. The loading button takes it. */
const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  withFocus(({ active, button, form }) => {
    const lost = active === null || active === button.ownerDocument.body
    return lost || (form.contains(active) && active.matches(":disabled"))
      ? Effect.sync(() => button.focus())
      : Effect.void
  }))

/** From the button on to the first refused field, unless people moved on while it saved. */
const FocusRejected = Command.make("OmegaForm.focusRejected", {}, () =>
  withFocus(({ active, button }) =>
    active === button ? FormFocusInvalid.make({ ref: Root }).effect : Effect.void
  ))

/** The headless form over `schema`, and how the components inside it read a field. */
export const formFor = <const Name extends string, T, E, A = T, R = never>(
  name: Name,
  schema: Schema.Codec<T, E>,
  options: Texts & { readonly save?: SaveWith<T, A, R> | undefined }
) => {
  const { save } = options
  const root = describe(schema)
  const decoder = decoderFor(validatorFor(schema, options.trans))
  const readField = fieldReaderFor(root, options)
  const Events = UiSchema.TaggedEnum({ Submitted: { value: Schema.declare((_): _ is A => true) } })

  const share = (
    { rejected, saving, session }: typeof FormModel.Type,
    fields: Shared["fields"]
  ): Shared => ({ state: session.state, errors: visibleErrors(session, rejected), saving, fields })

  // SAFETY: `result` is what `save` succeeded with, an `A`. Without `save`, `A` is `T` and `result` the decoded value.
  const submitted = ({ result }: { readonly result: unknown }) => Events.Submitted({ value: result as A })

  const Form = Html.component({
    name,
    props: Schema.Struct({ initial: Schema.optional(Schema.declare((_): _ is Initial<E> => true)) }),
    model: FormModel,
    message: FormMessage,
    events: Events,
    shares: {
      value: ({ collected, model }): Shared => share(model, collected),
      receives: ["ChangedField", "LeftField"],
      collects: {
        schema: Schema.Struct({ path: Schema.String, label: Schema.UndefinedOr(Schema.String), id: Schema.String })
      }
    },
    restore: false
  }).make({
    init: ($) => ({ session: startSession(root, $.props.initial), saving: false, rejected: [] }),
    update: {
      ChangedField: ($, { path, value }) =>
        $.evolve({ session: changeField(root, decoder, $.model.session, path, value) }),
      LeftField: ($, { path }) => $.evolve({ session: leaveField(decoder, $.model.session, path) }),
      SubmittedForm: ($) => {
        if ($.model.saving) return $.model
        const { session, value } = trySubmit(decoder, $.model.session)
        if (Option.isNone(value)) return $.evolve({ session }).run(FormFocusInvalid.make({ ref: Root }))
        if (save === undefined) return $.evolve({ session }).emit(submitted({ result: value.value }))
        const saved = Command.match(save(value.value), {
          onSuccess: (result) => FormMessage.Saved({ result }),
          onFailure: ({ errors }) => FormMessage.Refused({ errors })
        })
        return $.evolve({ session, saving: true, rejected: [] }).run(saved).run(FocusSubmit.make())
      },
      ClickedReset: ($) => $.evolve({ session: resetSession($.model.session) }),
      Saved: ($, { result }) => $.evolve({ saving: false }).emit(submitted({ result })),
      Refused: ($, { errors }) => $.evolve({ saving: false, rejected: errors }).run(FocusRejected.make())
    },
    parts: (p, model) => {
      const { saving, session } = model
      const form = share(model, p.collected)
      return {
        root: p.part("form", (b) => b.ref(Root).attr("novalidate", "").on("submit", FormMessage.SubmittedForm())),
        /** Never disabled: while the form saves it keeps the focus, and pressing it again does nothing. */
        submit: p.part("button", (b) =>
          b.ref(SubmitButton).attrs({ type: "submit", "data-loading": saving ? "" : undefined })),
        reset: p.part("button", (b) => b.attr("type", "button").on("click", FormMessage.ClickedReset())),
        /** A text field to draw by hand. */
        field: <const P extends Path<E>>(
          path: P & Holds<E, P, string>,
          { validateOnBlur }: { readonly validateOnBlur?: boolean | undefined } = {}
        ) => {
          const field = readField(form, path)
          const ids = { id: p.id("field", path), errorId: p.id("error", path) }
          return {
            ...field,
            ...ids,
            input: p.part("input", (b) => {
              const control = b
                .attrs(controlAttrs(field, ids, path))
                .disabled(saving)
                .value(field.value)
                .on("input", ({ value }) => FormMessage.ChangedField({ path, value }))
              return guides(path, validateOnBlur) ? control.on("blur", FormMessage.LeftField({ path })) : control
            })
          }
        },
        // SAFETY: the core starts the draft from the schema and writes only at its paths.
        values: session.state.draft as Draft<E>,
        isDirty: isDirty(session.state),
        isValid: session.isValid,
        submitted: session.state.submitted,
        saving
      }
    }
  })

  return { Form, readField }
}

export type Made<Name extends string, T, E, A, R> = ReturnType<typeof formFor<Name, T, E, A, R>>
