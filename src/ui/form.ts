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
import type { Holds, Initial, RootDraft } from "../core/shape.ts"
import { isDirty } from "../core/state.ts"
import { validatorFor } from "../core/validate.ts"
import { controlAttrs, guides, fieldReaderFor, type Shared, type Texts } from "./field.ts"

const Errors = Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }))

/** What the server found wrong, by path. An empty path is about no field in particular. */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors
}) {}

/**
 * The Command that saves a decoded value. The form shows what it is `Rejected` for, and waits for it: it has to end in
 * a success or a `Rejected`. So turn a timeout into a `Rejected`, and an interrupt too, which Effect UI doesn't report.
 */
export type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">

export const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path: Schema.String, value: Schema.Unknown },
  LeftField: { path: Schema.String },
  SubmittedForm: {},
  ClickedReset: {},
  ShownSaving: { value: Schema.Unknown },
  Saved: { result: Schema.Unknown },
  Refused: { errors: Errors }
})

const FormModel = Schema.Struct({
  session: Session,
  saving: Schema.Boolean,
  /** A reset came while it saved: a refusal would be about a draft that is gone. */
  outdated: Schema.Boolean,
  /** What the server said of the last submit. */
  rejected: Errors
})

const Root = Html.ref("OmegaForm", "form")
const SubmitButton = Html.ref("OmegaForm.submit", "button")

interface Focus {
  readonly button: HTMLButtonElement
  readonly active: Element | null
  /** No element has the focus. */
  readonly lost: boolean
  /** The focus is on a control of the form that can't hold it any more. */
  readonly stranded: boolean
}

const focusOf = (form: HTMLFormElement, button: HTMLButtonElement): Focus => {
  // SAFETY: the button is on the page, so its root is the document or a shadow root.
  const root = button.getRootNode() as Document | ShadowRoot
  const { activeElement, body } = button.ownerDocument
  const active = root.activeElement
  return {
    button,
    active,
    lost: activeElement === null || activeElement === body,
    // The method from `Node`: on the form, a control called `contains` would take its place.
    stranded: active !== null && active.matches(":disabled") && Node.prototype.contains.call(form, active)
  }
}

/** Where the focus is, once the form is drawn. Nothing happens without a DOM, as in a test host. */
const withFocus = (act: (focus: Focus) => Effect.Effect<unknown, never, Renderer.Refs>) =>
  Renderer.Refs.use((refs) => Effect.all({ form: refs.lookup(Root), button: refs.lookup(SubmitButton) })).pipe(
    Effect.flatMap(({ button, form }) =>
      Option.isSome(form) && Option.isSome(button) && "ownerDocument" in button.value
        ? act(focusOf(form.value, button.value))
        : Effect.void
    ),
    Effect.as(Component.noop)
  )

/** The browser drops the focus of a field it disables. The loading button takes it. */
const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  withFocus(({ button, lost, stranded }) => lost || stranded ? Effect.sync(() => button.focus()) : Effect.void))

/** From the button on to the first refused field, unless people moved on while it saved. */
const FocusRejected = Command.make("OmegaForm.focusRejected", {}, () =>
  withFocus(({ active, button, lost }) =>
    lost || active === button ? FormFocusInvalid.make({ ref: Root }).effect : Effect.void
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
    init: ($) => ({
      session: startSession(root, $.props.initial),
      saving: false,
      outdated: false,
      rejected: []
    }),
    update: {
      ChangedField: ($, { path, value }) =>
        $.evolve({ session: changeField(root, decoder, $.model.session, path, value) }),
      LeftField: ($, { path }) => $.evolve({ session: leaveField(decoder, $.model.session, path) }),
      SubmittedForm: ($) => {
        if ($.model.saving) return $.model
        const { session, value } = trySubmit(decoder, $.model.session)
        if (Option.isNone(value)) return $.evolve({ session }).run(FormFocusInvalid.make({ ref: Root }))
        if (save === undefined) return $.evolve({ session }).emit(submitted({ result: value.value }))
        return $.evolve({ session, saving: true, outdated: false, rejected: [] })
          .run(FocusSubmit.make().pipe(Command.map(() => FormMessage.ShownSaving({ value: value.value }))))
      },
      // Only now does it save, so even an answer at once finds the focus where it belongs.
      ShownSaving: ($, { value }) =>
        // SAFETY: `SubmittedForm` is the only one to send this, with what `trySubmit` decoded, and only with a `save`.
        $.run(Command.match(save!(value as T), {
          onSuccess: (result) => FormMessage.Saved({ result }),
          onFailure: ({ errors }) => FormMessage.Refused({ errors })
        })),
      // While it saves, the form stays busy: nothing can tell whether the server is done with the first draft.
      ClickedReset: ($) =>
        $.evolve({ session: resetSession($.model.session), outdated: $.model.saving, rejected: [] }),
      Saved: ($, { result }) => $.evolve({ saving: false }).emit(submitted({ result })),
      Refused: ($, { errors }) =>
        $.evolve({ saving: false, rejected: $.model.outdated ? [] : errors }).run(FocusRejected.make())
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
        values: session.state.draft as RootDraft<T, E>,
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
