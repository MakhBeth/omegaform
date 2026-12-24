import { Effect, Option, Predicate, Schema } from "effect"
import { Command, Component, Renderer, UiSchema, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { FormFocusInvalid } from "effect/ui/kit"
import { tagAt, withoutPending } from "../core/draft.ts"
import { describe, lookup } from "../core/meta.ts"
import { type At, contains, type Path } from "../core/path.ts"
import {
  changeField,
  clearSession,
  decoderFor,
  leaveField,
  resetSession,
  sessionSchema,
  startSession,
  trySubmit
} from "../core/session.ts"
import type { Holds, Initial, RootDraft, Tagged, TagOf } from "../core/shape.ts"
import { isDirty, rejections } from "../core/state.ts"
import { mergeTrans, resolveTrans, type TransInput } from "../core/trans.ts"
import { formatIssue, issuesFor, type ValidationIssue } from "../core/validate.ts"
import { type Classes, marked } from "./classes.ts"
import { controlAttrs, fieldReaderFor, guides, messagesByPath, type Shared, type Texts } from "./field.ts"

const Errors = Schema.Array(Schema.Struct({ path: Schema.String, message: Schema.String }))

/** An empty path is a general error. */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors
}) {}

/** Has to end in a success or a `Rejected`, timeouts and interrupts included: until then the form is busy. */
export type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">

/** The branch a union is on, for `Match`. `null` before a choice, and when the union itself is `null`. */
export interface TagPart<E> {
  (...root: [TagOf<NonNullable<E>>] extends [never] ? [never] : []): TagOf<NonNullable<E>> | null
  <const P extends Path<E>>(path: P & Tagged<E, P>): TagOf<NonNullable<At<E, P>>> | null
}

export const FormMessage = UiSchema.TaggedEnum({
  ChangedField: { path: Schema.String, value: Schema.Unknown },
  LeftField: { path: Schema.String },
  SubmittedForm: {},
  ClickedReset: {},
  ClickedClear: {},
  ShownSaving: { value: Schema.Unknown },
  Saved: { result: Schema.Unknown },
  Refused: { errors: Errors }
})

const FormModel = Schema.Struct({
  session: sessionSchema<ValidationIssue>(),
  saving: Schema.Boolean,
  /** Reset or cleared while it saved: a refusal is about a draft that is gone. */
  outdated: Schema.Boolean,
  rejected: Errors
})

const Report = Schema.Union([
  Schema.TaggedStruct("Field", { path: Schema.String, label: Schema.UndefinedOr(Schema.String), id: Schema.String }),
  Schema.TaggedStruct("Summary", { id: Schema.String })
])

type Report = typeof Report.Type

const summaryOf = (collected: ReadonlyArray<Report>) =>
  collected.find((report) => report._tag === "Summary")?.id

const Root = Html.ref("OmegaForm", "form")
const SubmitButton = Html.ref("OmegaForm.submit", "button")

interface Focus {
  readonly button: HTMLButtonElement
  readonly active: Element | null
  readonly lost: boolean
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
    // On the form itself, a control called `contains` would shadow the method.
    stranded: active !== null && active.matches(":disabled") && Node.prototype.contains.call(form, active)
  }
}

const withFocus = (act: (focus: Focus) => Effect.Effect<unknown, never, Renderer.Refs>) =>
  Renderer.Refs.use((refs) => Effect.all({ form: refs.lookup(Root), button: refs.lookup(SubmitButton) })).pipe(
    Effect.flatMap(({ button, form }) =>
      Option.isSome(form) && Option.isSome(button) && "ownerDocument" in button.value
        ? act(focusOf(form.value, button.value))
        : Effect.void
    ),
    Effect.as(Component.noop)
  )

// With a summary on the page people land on it, and its entries take them to each field.
const FocusErrors = Command.make(
  "OmegaForm.focusErrors",
  { args: { summary: Schema.UndefinedOr(Schema.String) } },
  ({ summary }) =>
    summary === undefined
      ? FormFocusInvalid.make({ ref: Root }).effect
      : Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
          Effect.map(Option.map((form) => {
            // No DOM in a test host.
            if (!("getRootNode" in form)) return
            // SAFETY: the form is on the page, so its root is the document or a shadow root.
            const page = form.getRootNode() as Document | ShadowRoot
            page.getElementById(summary)?.focus()
          })),
          Effect.as(Component.noop)
        )
)

// The browser drops the focus of a field it disables.
const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  withFocus(({ button, lost, stranded }) => lost || stranded ? Effect.sync(() => button.focus()) : Effect.void))

// Unless people moved on while it saved.
const FocusRejected = Command.make(
  "OmegaForm.focusRejected",
  { args: { summary: Schema.UndefinedOr(Schema.String) } },
  ({ summary }) =>
    withFocus(({ active, button, lost }) =>
      lost || active === button ? FocusErrors.make({ summary }).effect : Effect.void
    )
)

export const formFor = <const Name extends string, T, E, A = T, R = never>(
  name: Name,
  schema: Schema.Codec<T, E>,
  options: Texts & { readonly save?: SaveWith<T, A, R> | undefined },
  classes: Classes
) => {
  const { save } = options
  const baseTrans = resolveTrans(options.trans)
  const root = describe(schema)
  const decoder = decoderFor(issuesFor(schema))
  const readField = fieldReaderFor(root, options)
  const Events = UiSchema.TaggedEnum({ Submitted: { value: Schema.declare((_): _ is A => true) } })

  const share = (
    { rejected, saving, session }: typeof FormModel.Type,
    collected: ReadonlyArray<Report>,
    override?: TransInput
  ): Shared => {
    const trans = mergeTrans(resolveTrans(override), baseTrans)
    const fields = collected.filter((report) => report._tag === "Field")
    const found = [
      ...session.shown.map((issue) => formatIssue(issue, trans)),
      ...rejections(session.state, rejected)
    ]
    // A field that draws a whole list shows what is wrong with its items too.
    const lists = found.length === 0
      ? []
      : fields.filter(({ path }) => lookup(root, path, session.state.draft)?.type === "array")
    const errors = lists.length === 0
      ? found
      : found.map(({ message, path }) => ({
          message,
          path: lists.find((list) => contains(list.path, path))?.path ?? path
        }))
    return {
      state: session.state,
      errors,
      messages: messagesByPath(errors),
      saving,
      trans,
      fields
    }
  }

  // SAFETY: `result` is what `save` succeeded with. Without `save`, `A` is `T`.
  const submitted = ({ result }: { readonly result: unknown }) => Events.Submitted({ value: result as A })

  const Form = Html.component({
    name,
    props: Schema.Struct({
      initial: Schema.optional(Schema.declare((_): _ is Initial<E> => true)),
      trans: Schema.optional(Schema.declare((_): _ is TransInput => true))
    }),
    model: FormModel,
    message: FormMessage,
    events: Events,
    shares: {
      value: ({ collected, model, props }): Shared => share(model, collected, props.trans),
      receives: ["ChangedField", "LeftField"],
      collects: { schema: Report }
    },
    restore: false
  }).make({
    init: ($) => ({
      session: startSession<ValidationIssue>(root, $.props.initial),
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
        if (Option.isNone(value)) {
          return $.evolve({ session }).run(FocusErrors.make({ summary: summaryOf($.collected) }))
        }
        if (save === undefined) return $.evolve({ session }).emit(submitted({ result: value.value }))
        return $.evolve({ session, saving: true, outdated: false, rejected: [] })
          .run(FocusSubmit.make().pipe(Command.map(() => FormMessage.ShownSaving({ value: value.value }))))
      },
      // Saves only now, so even an immediate refusal finds the focus on the button.
      ShownSaving: ($, { value }) =>
        // SAFETY: only `SubmittedForm` sends this, with a decoded value, and only with a `save`.
        $.run(Command.match(save!(value as T), {
          onSuccess: (result) => FormMessage.Saved({ result }),
          onFailure: ({ errors }) => FormMessage.Refused({ errors })
        })),
      ClickedReset: ($) =>
        $.evolve({ session: resetSession($.model.session), outdated: $.model.saving, rejected: [] }),
      ClickedClear: ($) =>
        $.evolve({ session: clearSession(root, $.model.session), outdated: $.model.saving, rejected: [] }),
      Saved: ($, { result }) => $.evolve({ saving: false }).emit(submitted({ result })),
      Refused: ($, { errors }) => {
        const rejected = $.model.outdated ? [] : errors
        const summary = rejected.length > 0 ? summaryOf($.collected) : undefined
        return $.evolve({ saving: false, rejected }).run(FocusRejected.make({ summary }))
      }
    },
    parts: (p, model) => {
      const { saving, session } = model
      const form = share(model, p.collected, p.props.trans)
      const { class: shared, ...mark } = marked(classes, "submit")
      const submit = p.part("button", (b) =>
        b.ref(SubmitButton).attrs({
          ...mark,
          type: "submit",
          "aria-disabled": saving ? "true" : undefined,
          "data-loading": saving ? "" : undefined
        }))
      return {
        root: p.part("form", (b) => b.ref(Root).attr("novalidate", "").on("submit", FormMessage.SubmittedForm())),
        /** Never `disabled`: it holds the focus while the form saves. */
        // A part adds its class to the button's: only from outside can the button's replace it.
        submit: View.wrapPart(submit, <B extends View.PartTarget<"button">>(button: B): ReturnType<B["attr"]> =>
          submit(View.isElementBuilder(button) && button.elementAttrs["class"] !== undefined
            ? button
            // SAFETY: a builder's `attr` returns the same builder.
            : button.attr("class", shared) as B)),
        reset: p.part("button", (b) => b.attr("type", "button").on("click", FormMessage.ClickedReset())),
        clear: p.part("button", (b) => b.attr("type", "button").on("click", FormMessage.ClickedClear())),
        field: <const P extends Path<E>>(
          path: P & Holds<E, P, string>,
          { validateOnBlur }: { readonly validateOnBlur?: boolean | undefined } = {}
        ) => {
          const { errors, label, required, value: held } = readField(form, path)
          const value = Predicate.isString(held) ? held : ""
          const ids = { id: p.id("field", path), errorId: p.id("error", path) }
          const state = { invalid: errors.length > 0, required, hint: false, tip: false }
          return {
            value,
            label,
            required,
            errors,
            ...ids,
            input: p.part("input", (b) => {
              const control = b
                .attrs(controlAttrs(state, { ...ids, hintId: p.id("hint", path), tipId: p.id("tip", path) }, path))
                .attr("type", "text")
                .disabled(saving)
                .value(value)
                .on("input", ({ value }) => FormMessage.ChangedField({ path, value }))
              return guides(path, validateOnBlur) ? control.on("blur", FormMessage.LeftField({ path })) : control
            })
          }
        },
        // SAFETY: the core returns one of the tags the schema gives the union at `path`.
        tag: ((path = "") => tagAt(root, session.state.draft, path)) as TagPart<E>,
        // SAFETY: the core starts the draft from the schema and writes only at its paths.
        values: withoutPending(session.state.draft) as RootDraft<T, E>,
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
