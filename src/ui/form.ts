import { Array as Arr, Console, Effect, Equal, Option, pipe, Predicate, Result, Schema, type Types } from "effect"
import { Command, Component, Renderer, UiSchema, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { FormFocusInvalid } from "effect/ui/kit"
import { issuesFor, type ValidationIssue } from "../core/check.ts"
import { tagAt, withoutPending } from "../core/draft.ts"
import { formatIssue } from "../core/messages.ts"
import { describe, lookup, type Node as MetaNode } from "../core/meta.ts"
import { leavesOut } from "../core/outline.ts"
import type { Posted } from "../core/posted.ts"
import { type At, contains, nameOf, type Path, segments } from "../core/path.ts"
import {
  addRowTo,
  addStructTo,
  changeField,
  clearSession,
  decoderFor,
  followSession,
  leaveField,
  removeRowFrom,
  resetSession,
  type Session,
  sessionSchema,
  startSession,
  trySubmit
} from "../core/session.ts"
import type { Holds, Initial, Listed, RootDraft, Tagged, TagOf } from "../core/shape.ts"
import {
  type FormState,
  indexPath,
  isBaseline,
  isDirty,
  isStart,
  rejections,
  rowPath,
  rows,
  saved,
  unfilled
} from "../core/state.ts"
import { isErrorKey, mergeTrans, resolveTrans, type Trans, type TransInput } from "../core/trans.ts"
import {
  errorsOnPage,
  type Filled,
  isKept,
  keepOnly,
  onPage,
  type UnfilledRows,
  withoutUnfilled
} from "../core/unfilled.ts"
import { marked, replaceable } from "./classes.ts"
import {
  controlAttrs,
  fieldReaderFor,
  guides,
  type Look,
  messagesByPath,
  RowsToAdd,
  type Shared,
  type Texts
} from "./field.ts"
import { focusInvalidList, focusRow, type ListParts, rowPartsFor, RowTarget } from "./rows.ts"
import { LeavingKey } from "./unsaved.ts"

const Errors = Schema.Array(Schema.Struct({
  path: Schema.String,
  /** What people read, unless `trans` has a text for `key`. */
  message: Schema.String,
  /** Looked up in `trans`, for a form in several languages, such as `signup.errors.taken`. */
  key: Schema.optionalKey(Schema.String.pipe(Schema.refine(isErrorKey))),
  /** The values the translation puts in its text. */
  params: Schema.optionalKey(Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Finite])))
}))

/**
 * The error `save` fails with when the server rejects the values. An error with a field path is shown on that field
 * until the field or an enclosing list or struct changes. For example, adding a row to a list hides the errors in all
 * its rows. An empty path applies to the whole form and appears only in `Errors`.
 *
 * @example
 * ```ts
 * new OmegaForm.Rejected({
 *   errors: [
 *     { path: "", message: "Your account was not created" },
 *     { path: "people.0.email", message: "This address already has an account", key: "signup.errors.taken" }
 *   ]
 * })
 * ```
 */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("OmegaForm.Rejected", {
  errors: Errors
}) {}

export type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">

export interface TagPart<E> {
  (...root: [TagOf<NonNullable<E>>] extends [never] ? [never] : []): TagOf<NonNullable<E>> | null
  <const P extends Path<E>>(path: P & Tagged<E, P>): TagOf<NonNullable<At<E, P>>> | null
}

export type FormProps<E> = {
  /**
   * The starting values, encoded. Any field may be omitted. Changing `initial` alone has no effect, unless `make` got
   * `followInitial`. To show another record, change the `key` of `Form`.
   */
  readonly initial?: Initial<E> | undefined
  /**
   * The form as the browser posted it, from `OmegaForm.read`: it draws what people typed, with the errors. It takes the
   * place of `initial`.
   */
  readonly from?: Posted | undefined
  /** The messages of this form. They go over the `trans` of `init` and `extend`, one message at a time. */
  readonly trans?: TransInput | undefined
  /**
   * `false` for a form with nothing to lose, such as a search: a `Leaving` above it doesn't ask for its changes, and
   * discarding leaves it alone.
   */
  readonly askBeforeLeaving?: boolean | undefined
}

/** `true`, or also what `save` answered, as the new `initial`. `undefined` when the answer doesn't have it. */
export type FollowInitial<T, E, A> = boolean | ((result: A, sent: T) => Initial<E> | undefined)

export type FieldPart = {
  readonly value: string
  readonly label: string
  readonly required: boolean
  readonly errors: ReadonlyArray<string>
  /** The input's id, for its label's `for` attribute. */
  readonly id: string
  /** The id to put on the error element: the input references it. */
  readonly errorId: string
  readonly input: View.Part<"input", []>
}

export const FieldsTypeId = "~OmegaForm/Fields" as const

/**
 * The fields of a form, as its inputs need them: a form itself has them, and so has the form in its view. A page finds
 * the form by itself, so this names it only for the types.
 */
export interface Fields<in out Name extends string, in out E, out T = unknown> {
  readonly [FieldsTypeId]: {
    readonly name: Name
    readonly _Name?: Types.Invariant<Name>
    readonly _E?: Types.Invariant<E>
    readonly _T?: Types.Covariant<T>
  }
}

export const nameIn = <const Name extends string, E>(name: Name): Fields<Name, E> => ({ [FieldsTypeId]: { name } })

/** Parts are functions that take one of your elements and return it wired up: `submit(h.button).children("Save")`. */
export type FormParts<T, E> = {
  /**
   * The `<form>`, required: `root(h.form)`. Without it nothing submits. It gets `method="post"`, unless you set another
   * one: until the page's code has loaded, a GET would write the values in the address.
   */
  readonly root: View.Part<"form", []>
  /**
   * The submit button. While saving, it gets `aria-disabled` and `data-loading`, and presses are ignored. Never add
   * `disabled`: the button keeps focus while saving, and people submit to see what to fix.
   */
  readonly submit: ReturnType<typeof replaceable<"button", never>>
  /**
   * A button that resets to `initial` or the last saved values, or to the schema defaults after `clear`. Most forms are
   * better without it: people press it by mistake and lose their input.
   */
  readonly reset: View.Part<"button", []>
  /** A button that resets to the schema defaults, ignoring `initial`. For example, "Start a new ticket" on a copy. */
  readonly clear: View.Part<"button", []>
  /**
   * The parts of one text field, for markup that `Input` can't provide. You render the label and errors yourself.
   * Prefer `Input`: `Errors` can't link to a field rendered with this.
   *
   * @example
   * ```ts
   * const name = field("name")
   *
   * h.label.attr("for", name.id).children(name.label),
   * name.input(h.input),
   * h.p.attr("id", name.errorId).children(name.errors[0] ?? "")
   * ```
   */
  readonly field: <const P extends Path<E>>(
    path: P & Holds<E, P, string>,
    options?: { readonly validateOnBlur?: boolean | undefined }
  ) => FieldPart
  /**
   * The current branch of a union: `{ _tag: "Cat" }`, or `null` before a choice is made and when the union itself is
   * `null`. It holds only the `_tag`: the fields are in `values`. When the form itself is a union, call it without a
   * path.
   *
   * @example
   * ```ts
   * Match.value(tag("pet")).pipe(
   *   Match.tag("Cat", () => OwnerForm.Input(h, "pet.lives")),
   *   Match.tag("Dog", () => OwnerForm.Input(h, "pet.breed")),
   *   Match.when(null, () => null),
   *   Match.exhaustive
   * )
   * ```
   */
  readonly tag: TagPart<E>
  /**
   * The rows of a list, with buttons to add and remove them. In forms with rows, also render `Status` so removed rows
   * are announced.
   *
   * @example
   * ```ts
   * const people = array("people")
   *
   * people.rows.map((person) =>
   *   person.root(h.fieldset).children(
   *     person.title(h.legend).children(`Person ${person.index + 1}`),
   *     TeamForm.Input(h, `${person.path}.name`),
   *     person.remove(h.button).children("Remove")
   *   )
   * ),
   * people.error(h.p),
   * people.add(h.button).children("Add another person")
   * ```
   */
  readonly array: <const P extends Path<E>>(path: P & Listed<E, P>) => ListParts<`${P}.${number}`>
  /**
   * The current form values, encoded and not validated. Any field may be missing, and a partially typed number, such as
   * `-`, is an object. The decoded value goes to `save`, or to `Submitted` in a form without `save`.
   */
  readonly values: RootDraft<T, E>
  /** Whether anything has changed since `initial`, the last save or `clear`. */
  readonly isDirty: boolean
  /** `undefined` until the current values are validated. Don't disable the submit button with it. */
  readonly isValid: boolean | undefined
  /** Whether a submission was attempted, even if unsuccessful. */
  readonly submitted: boolean
  readonly saving: boolean
}

export const FormMessage = UiSchema.TaggedEnum({
  /** `typed` when people did it in a control, not the page with `write`. */
  ChangedField: { path: Schema.String, value: Schema.Unknown, typed: Schema.optional(Schema.Boolean) },
  LeftField: { path: Schema.String },
  AddedRow: { path: Schema.String },
  RemovedRow: { path: Schema.String },
  AddedStruct: { path: Schema.String },
  RemovedStruct: { path: Schema.String },
  PressedSubmit: {},
  SubmittedForm: {},
  ChangedInitial: {},
  LostFocus: {},
  LeftControl: { isGone: Schema.Boolean },
  MovedFocus: {},
  ClickedReset: {},
  ClickedClear: {},
  DiscardedChanges: {},
  ShownSaving: { value: Schema.Unknown },
  Saved: { result: Schema.Unknown, answer: Schema.Unknown },
  Refused: { errors: Errors }
})

const FormModel = Schema.Struct({
  session: sessionSchema<ValidationIssue>(),
  /** Kept here, since the browser goes on from the state of the server without its `from`. */
  isPosted: Schema.Boolean,
  saving: Schema.Boolean,
  /** A pointer pressed the submit button, and its submit is still to come. */
  pressed: Schema.Boolean,
  /** What is being saved. A reset or a clear drops it: the answer is about a draft that is gone. */
  sent: Schema.UndefinedOr(Schema.declare((_): _ is FormState => true)),
  rejected: Errors,
  /** The last save was refused, even without errors to show. */
  refused: Schema.Boolean,
  /** The paths, with row keys, left out without a value when the last submit stopped. */
  missing: Schema.Array(Schema.String),
  removed: Schema.UndefinedOr(Schema.Struct({ path: Schema.String, row: Schema.Finite, left: Schema.Finite })),
  /** With `followInitial`, when an `initial` came that the form hasn't taken yet. */
  newer: Schema.UndefinedOr(Schema.Literals(["before the save", "while saving"])),
  /** People wrote in a control and are still in it. The same value may be another text, which the form can't see. */
  typing: Schema.Boolean,
  /** The form moves the focus itself, to what a save was refused for. */
  movingFocus: Schema.Boolean,
  /** How often the form started again. */
  starts: Schema.Finite
})

export const Report = UiSchema.TaggedEnum({
  Field: {
    path: Schema.String,
    label: Schema.UndefinedOr(Schema.String),
    rowsToAdd: RowsToAdd,
    id: Schema.String
  },
  Summary: { id: Schema.String },
  Generated: {
    pick: Schema.UndefinedOr(Schema.Array(Schema.String)),
    omit: Schema.UndefinedOr(Schema.Array(Schema.String)),
    labels: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
  }
})

type Report = typeof Report.Type

const summaryOf = (collected: ReadonlyArray<Report>) =>
  collected.find(Report.is("Summary"))?.id

const fieldsIn = ({ rowKeys }: FormState, collected: ReadonlyArray<Report>) =>
  collected.filter(Report.is("Field")).flatMap((report) => {
    const path = indexPath(rowKeys, report.path)
    return path === undefined ? [] : [{ ...report, path }]
  })

const generatedIn = (collected: ReadonlyArray<Report>) => collected.filter(Report.is("Generated"))

const isOutIn = (collected: ReadonlyArray<Report>) => {
  const generated = generatedIn(collected)
  return (name: string, node: MetaNode) =>
    generated.length > 0 && generated.every((selection) => leavesOut(selection)(name, node))
}

const mayLeaveOut = (collected: ReadonlyArray<Report>) => {
  const generated = generatedIn(collected)
  return generated.length > 0 && generated.every(({ omit = [], pick }) => pick !== undefined || omit.length > 0)
}

const FormKey = Component.sharedKey({
  name: "OmegaForm",
  // SAFETY: only the form makes the value, and nothing reads it from outside the page.
  schema: Schema.Any as Schema.Codec<Shared>,
  message: FormMessage,
  receives: ["ChangedField", "LeftField", "AddedRow", "RemovedRow", "AddedStruct", "RemovedStruct"],
  reports: Report
})

export type Key<Name extends string> = Component.SharedKey<
  Name,
  Shared,
  Component.Shared.Receives<typeof FormKey>,
  Component.Shared.Report<typeof FormKey>
>

/**
 * What the components in a form read it by. All forms share one key, so an input is one component and not one per form:
 * it finds the nearest form above it. The types keep the forms apart by their names.
 */
// SAFETY: a name exists only in the types.
export const keyOf = <Name extends string>(): Key<Name> => FormKey as never

const Root = Html.ref("OmegaForm", "form")

/** Until the code runs the browser submits the form itself, and its default, GET, writes the values in the address. */
const postedByDefault = <R>(part: View.Part<"form", [], R>) =>
  View.wrapPart(part, <B extends View.PartTarget<"form">>(element: B): ReturnType<B["attr"]> =>
    // SAFETY: a builder's `attr` returns the same builder.
    // HTML ignores the case of a name, so `METHOD` is a method too.
    part(View.isElementBuilder(element) && Object.keys(element.elementAttrs).some((name) => name.toLowerCase() === "method")
      ? element
      : element.attr("method", "post") as B))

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

const opening = (root: Element) =>
  "getAnimations" in root && "CSSAnimation" in globalThis
    ? root.getAnimations({ subtree: true }).flatMap((animation) =>
        animation instanceof CSSAnimation
        && animation.animationName === "omega-form-open"
        && animation.playState !== "finished"
          ? [animation.finished]
          : []
      )
    : []

const focusSummary = (form: HTMLFormElement, id: string): Effect.Effect<void> => {
  // No DOM in a test host.
  if (!("getRootNode" in form)) return Effect.void
  // SAFETY: the form is on the page, so its root is the document or a shadow root.
  const page = form.getRootNode() as Document | ShadowRoot
  const target = page.getElementById(id)
  if (target === null) return Effect.void
  const animations = Node.prototype.contains.call(form, target)
    ? opening(form)
    : [...opening(form), ...opening(target)]
  if (animations.length === 0) return Effect.sync(() => target.focus())
  const before = page.activeElement
  return Effect.promise(() => Promise.allSettled(animations)).pipe(
    Effect.andThen(Effect.sync(() => {
      if (!target.isConnected || target.childElementCount === 0) return
      const { activeElement, body } = form.ownerDocument
      if (page.activeElement === before || activeElement === null || activeElement === body) target.focus()
    }))
  )
}

// With a summary on the page people land on it, and its entries take them to each field.
const FocusErrors = Command.make(
  "OmegaForm.focusErrors",
  { args: { summary: Schema.UndefinedOr(Schema.String) } },
  ({ summary }) =>
    summary === undefined
      ? Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
          Effect.map(Option.map((form) => "ownerDocument" in form ? focusInvalidList(form) : undefined)),
          Effect.andThen(FormFocusInvalid.make({ ref: Root }).effect)
        )
      : Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
          Effect.flatMap(Option.match({
            onNone: () => Effect.void,
            onSome: (form) => focusSummary(form, summary)
          })),
          Effect.as(Component.noop)
        )
)

const LogMissing = Command.make(
  "OmegaForm.logMissing",
  { args: { form: Schema.String, names: Schema.Array(Schema.String) } },
  ({ form, names }) =>
    Effect.forEach(names, (name) =>
      Console.error(
        `OmegaForm ${form}: "${name}" isn't on the page and nobody gave it a value. `
        + "Put it in `initial`, or give it a default in the schema"
      ), { discard: true }).pipe(Effect.as(Component.noop))
)

// Another window or tab sends `focusout` too, and leaves the focus of the page where it was.
const IsGone = Command.make("OmegaForm.isGone", {}, () =>
  Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
    Effect.map(Option.match({
      onNone: () => true,
      onSome: (form) => {
        // No DOM in a test host.
        if (!("getRootNode" in form)) return true
        // SAFETY: the form is on the page, so its root is the document or a shadow root.
        const { activeElement } = form.getRootNode() as Document | ShadowRoot
        return activeElement === null || !Node.prototype.contains.call(form, activeElement)
      }
    }))
  ))

// The browser drops the focus of a field it disables.
const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  withFocus(({ button, lost, stranded }) => lost || stranded ? Effect.sync(() => button.focus()) : Effect.void))

// As after any click, without a ring around it.
const FocusPressed = Command.make("OmegaForm.focusPressed", {}, () =>
  withFocus(({ button }) => Effect.sync(() => button.focus({ focusVisible: false }))))

// Unless people moved on while it saved.
const FocusRejected = Command.make(
  "OmegaForm.focusRejected",
  { args: { summary: Schema.UndefinedOr(Schema.String) } },
  ({ summary }) =>
    withFocus(({ active, button, lost }) =>
      lost || active === button ? FocusErrors.make({ summary }).effect : Effect.void
    )
)

// Taking out a row takes its button too, and the focus with it. A new row is drawn only after the render.
const FocusRow = Command.make(
  "OmegaForm.focusRow",
  { args: { path: Schema.String, to: RowTarget } },
  ({ path, to }) =>
    Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
      Effect.map(Option.map((form) => "ownerDocument" in form ? focusRow(form, path, to) : undefined)),
      Effect.as(Component.noop)
    )
)

/** To the form, the provider of any app. */
export type TextsProvider = Component.SharedKey<"OmegaForm.texts", unknown>

/** The texts that come from a provider of the app: see `textsFrom`. The `trans` of the form goes over them. */
export interface ProviderTexts {
  /** The fixed messages under those of the provider. */
  readonly under: Trans | undefined
  readonly reads: { readonly shared: { readonly provider: TextsProvider; readonly optional: true } }
  readonly trans: (reads: { readonly shared: unknown }) => Trans | undefined
}

export type FormOptions<T, E, A, R> = Texts & {
  readonly save?: SaveWith<T, A, R> | undefined
  readonly followInitial?: FollowInitial<T, E, A> | undefined
  readonly provided?: ProviderTexts | undefined
  readonly omitUnfilledRows?: UnfilledRows | undefined
}

export const formFor = <const Name extends string, T, E, A = T, R = never>(
  name: Name,
  schema: Schema.Codec<T, E>,
  options: FormOptions<T, E, A, R>,
  look: Look
) => {
  const { classes } = look
  const { followInitial = false, provided, save } = options
  const baseTrans = resolveTrans(options.trans)
  const root = describe(schema)
  const { omitUnfilledRows: lists } = options
  const validate = issuesFor(schema)
  // Kept by draft, so the page loses the same rows as the value.
  const omission = decoderFor<Filled, never>((draft) => Result.succeed(withoutUnfilled(root, draft, lists)))
  const decoder = decoderFor((draft) =>
    Result.flatMap(omission.check(draft), ({ draft: filled, kept }) => errorsOnPage(validate(filled), kept))
  )
  const readField = fieldReaderFor(root, options)
  const Events = UiSchema.TaggedEnum({ Submitted: { value: Schema.declare((_): _ is A => true) } })

  /** With row keys, the fields every `AutoGen` leaves out, nobody draws and nobody gave a value. */
  const missingIn = (state: FormState, collected: ReadonlyArray<Report>): ReadonlyArray<string> => {
    // Otherwise every edit of a valid form would walk the whole draft for nothing.
    if (!mayLeaveOut(collected)) return []
    const fields = fieldsIn(state, collected)
    const { kept } = Result.getOrThrow(omission.check(state.draft))
    return unfilled(root, state, isOutIn(collected))
      .filter((path) => isKept(kept, path) && !fields.some((field) => contains(field.path, path)))
      .map((path) => rowPath(state.rowKeys, path))
  }

  /** The ones still missing after an edit. One that comes back later waits for the next submit. */
  const stillMissing = (
    { missing }: typeof FormModel.Type,
    { state }: Session<ValidationIssue>,
    collected: ReadonlyArray<Report>
  ) => missing.length === 0 ? missing : Arr.intersection(missingIn(state, collected), missing)

  const share = (
    { isPosted, missing, rejected, removed, saving, session, starts }: typeof FormModel.Type,
    collected: ReadonlyArray<Report>,
    { trans: override }: FormProps<E>,
    reads: { readonly shared: unknown }
  ): Shared => {
    const trans = mergeTrans(resolveTrans(override), mergeTrans(baseTrans, provided?.trans(reads)))
    const fields = fieldsIn(session.state, collected)
    const whole = new Set(session.shown.length === 0 ? [] : fields.map(({ path }) => path))
    const known = [
      ...session.shown.map((issue) => formatIssue(issue, trans, !whole.has(issue.path))),
      ...rejections(session.state, rejected).map(({ key, message, params, path }) => ({
        path,
        message: (key === undefined ? undefined : trans?.(key, params)) ?? message
      }))
    ]
    const unfilledNow = missing.length > 0 || session.isValid === true ? missingIn(session.state, collected) : []
    const reported = Arr.intersection(unfilledNow, missing)
      .flatMap((path) => indexPath(session.state.rowKeys, path) ?? [])
    const found = [
      ...known,
      ...reported
        .filter((path) => !known.some((error) => error.path === path))
        .map((path) => formatIssue({ path, key: "validation.empty" }, trans))
    ]
    // A field that draws a whole list shows what is wrong with its items too.
    const errors = pipe(
      found,
      Arr.match({
        onEmpty: () => [],
        onNonEmpty: (found) => {
          const lists = fields.filter(({ path }) => lookup(root, path, session.state.draft)?.type === "array")
          return found.map(({ message, path }) => ({
            message,
            path: lists.find((list) => contains(list.path, path))?.path ?? path
          }))
        }
      })
    )
    return {
      state: session.state,
      errors,
      messages: messagesByPath(errors),
      isValid: reported.length > 0 || (session.isValid === true && unfilledNow.length > 0) ? false : session.isValid,
      saving,
      isPosted,
      removed,
      trans,
      fields,
      summary: summaryOf(collected),
      start: starts,
      labels: Object.fromEntries(generatedIn(collected).flatMap(({ labels }) => Object.entries(labels))),
      isOut: isOutIn(collected),
      readField,
      look
    }
  }

  /** `undefined` in a row that is gone: nothing changes there. */
  const indexIn = ({ session }: typeof FormModel.Type, path: string) => indexPath(session.state.rowKeys, path)

  // SAFETY: `result` is what `save` succeeded with. Without `save`, `A` is `T`.
  const submitted = ({ result }: { readonly result: unknown }) => Events.Submitted({ value: result as A })

  const rejectedIn = ({ kept, rejected = [] }: Partial<Posted> = {}) =>
    kept === undefined ? rejected : rejected.map((error) => ({ ...error, path: onPage(kept, error.path) }))

  type Start = Pick<typeof FormModel.Type, "session" | "newer" | "starts" | "typing">

  const startFrom = (session: Session<ValidationIssue>, starts: number, initial: Initial<E> | undefined): Start => ({
    session: followSession(root, session, initial),
    newer: undefined,
    starts: starts + 1,
    typing: false
  })

  /** Takes the newest `initial` when nothing is unsaved and nobody is writing. */
  const settled = ({ newer, session, starts, typing }: Start, { initial }: FormProps<E>): Start =>
    newer === undefined || typing || isDirty(session.state)
      ? { session, newer: newer && "before the save", starts, typing }
      : startFrom(session, starts, initial)

  /** The reason of a refusal stays, but not on fields that now hold other values. */
  const taken = (start: Start, { rejected }: typeof FormModel.Type) => ({
    ...start,
    rejected: rejected.filter(({ path }) => path === ""),
    missing: [],
    removed: undefined
  })

  /** From the newest `initial` when one is waiting, else from where the form started or last saved. */
  const startAgain = ({ newer, session }: typeof FormModel.Type, { initial }: FormProps<E>) =>
    newer === undefined ? resetSession(session) : clearSession(root, session, initial)

  const restarted = (session: Session<ValidationIssue>, { starts }: typeof FormModel.Type) => ({
    session,
    starts: starts + 1,
    newer: undefined,
    typing: false,
    sent: undefined,
    rejected: [],
    refused: false,
    missing: [],
    removed: undefined
  })

  const props: Schema.Codec<FormProps<E>> = Schema.Struct({
    askBeforeLeaving: Schema.optional(Schema.Boolean),
    initial: Schema.optional(Schema.declare((_): _ is Initial<E> => true)),
    from: Schema.optional(Schema.declare((_): _ is Posted => true)),
    trans: Schema.optional(Schema.declare((_): _ is TransInput => true))
  })

  const Form = Html.component({
    name,
    props,
    model: FormModel,
    message: FormMessage,
    events: Events,
    shares: {
      key: keyOf<Name>(),
      schema: FormKey.sharesSchema,
      value: ({ collected, model, props, reads }): Shared => share(model, collected, props, reads),
      receives: ["ChangedField", "LeftField", "AddedRow", "RemovedRow", "AddedStruct", "RemovedStruct"],
      collects: { schema: Report }
    },
    reads: {
      // SAFETY: only `provided.trans` looks at `shared`. Without `provided`, it isn't even there.
      ...(provided?.reads ?? {}) as ProviderTexts["reads"],
      leaving: {
        provider: LeavingKey,
        optional: true,
        report: ({ refused, saving, session }, { askBeforeLeaving = true }, id) => ({
          form: id("form"),
          dirty: askBeforeLeaving && isDirty(session.state),
          saving: askBeforeLeaving && saving,
          refused: askBeforeLeaving && refused
        }),
        onChange: () => FormMessage.DiscardedChanges()
      }
    },
    restore: false
  }).make({
    onPropsChange: (props, previous) =>
      followInitial === false || Equal.equals(props.initial, previous.initial)
        ? undefined
        : FormMessage.ChangedInitial(),
    init: ($) => ({
      session: $.props.from?.session ?? startSession<ValidationIssue>(root, $.props.initial),
      isPosted: $.props.from !== undefined,
      saving: false,
      pressed: false,
      sent: undefined,
      rejected: rejectedIn($.props.from),
      refused: false,
      missing: [],
      removed: undefined,
      newer: undefined,
      typing: false,
      movingFocus: false,
      starts: 0
    }),
    update: {
      ChangedField: ($, { path, typed = false, value }) => {
        const index = indexIn($.model, path)
        if (index === undefined) return $.model
        const isControl = fieldsIn($.model.session.state, $.collected).some((field) => field.path === index)
        const session = changeField(root, decoder, $.model.session, index, value, isControl)
        const typing = $.model.typing || (typed && followInitial !== false)
        const next = settled({ ...$.model, session, typing }, $.props)
        if (!$.model.saving && next.session !== session) return $.evolve(taken(next, $.model))
        return $.evolve({ session, typing, missing: stillMissing($.model, session, $.collected), removed: undefined })
      },
      LeftField: ($, { path }) => {
        const index = indexIn($.model, path)
        return index === undefined ? $.model : $.evolve({ session: leaveField(decoder, $.model.session, index) })
      },
      AddedRow: ($, { path }) => {
        const list = indexIn($.model, path)
        if (list === undefined) return $.model
        const session = addRowTo(root, decoder, $.model.session, list)
        const added = rows(session.state, list).at(-1)
        const next = $.evolve({ session, removed: undefined })
        return added === undefined
          ? next
          : next.run(FocusRow.make({ path: rowPath(session.state.rowKeys, added.path), to: "control" }))
      },
      RemovedRow: ($, { path }) => {
        const gone = indexIn($.model, path)
        if (gone === undefined) return $.model
        const keys = segments(gone)
        const [list, index] = [keys.slice(0, -1).join("."), Number(keys.at(-1))]
        const session = removeRowFrom(root, decoder, $.model.session, list, index)
        const left = rows(session.state, list)
        // The row that takes its place, or the one before, or the button that adds one.
        const next = left[index] ?? left.at(-1)
        return $.evolve({ session, removed: { path, row: index + 1, left: left.length } })
          .run(FocusRow.make({
            path: rowPath(session.state.rowKeys, next?.path ?? list),
            to: next === undefined ? "add" : "row"
          }))
      },
      AddedStruct: ($, { path }) => {
        const index = indexIn($.model, path)
        if (index === undefined) return $.model
        const session = addStructTo(root, decoder, $.model.session, index)
        return $.evolve({ session, removed: undefined }).run(FocusRow.make({ path, to: "section" }))
      },
      RemovedStruct: ($, { path }) => {
        const index = indexIn($.model, path)
        if (index === undefined) return $.model
        const session = changeField(root, decoder, $.model.session, index, undefined, false)
        return $.evolve({ session, missing: stillMissing($.model, session, $.collected), removed: undefined })
          .run(FocusRow.make({ path, to: "section-add" }))
      },
      PressedSubmit: ($) => $.evolve({ pressed: true }),
      SubmittedForm: ($) => {
        // After a press the field is left first: it may still have something to say.
        if ($.model.pressed) {
          return $.evolve({ pressed: false })
            .run(FocusPressed.make().pipe(Command.map(() => FormMessage.SubmittedForm())))
        }
        if ($.model.saving) return $.model
        if (lists) {
          // A default may have changed since this draft was last checked, even by another form.
          omission.forget($.model.session.state.draft)
          decoder.forget($.model.session.state.draft)
        }
        const missing = missingIn($.model.session.state, $.collected)
        const tried = trySubmit(decoder, $.model.session, missing.length > 0)
        // Only a valid draft loses its blank rows on the page: the errors of `save` name the rows it got.
        const { state } = tried.session
        const session = Option.isSome(tried.value)
          ? { ...tried.session, state: keepOnly(state, Result.getOrThrow(omission.check(state.draft))) }
          : tried.session
        const { value } = tried
        const next = $.evolve({ session, missing, removed: undefined })
        if (Option.isNone(value)) {
          return next.run(
            FocusErrors.make({ summary: summaryOf($.collected) }),
            LogMissing.make({ form: name, names: Arr.dedupe(missing.map(nameOf)) })
          )
        }
        if (save === undefined) {
          // Enter in a row left out takes the focus away with it.
          const result = submitted({ result: value.value })
          return lists
            ? $.evolve({ session, missing, rejected: [], removed: undefined }).run(FocusSubmit.make()).emit(result)
            : next.emit(result)
        }
        return $.evolve({
          session,
          saving: true,
          sent: session.state,
          rejected: [],
          refused: false,
          missing,
          removed: undefined
        })
          .run(FocusSubmit.make().pipe(Command.map(() => FormMessage.ShownSaving({ value: value.value }))))
      },
      // Saves only now, so even an immediate refusal finds the focus on the button.
      ShownSaving: ($, { value }) =>
        // SAFETY: only `SubmittedForm` sends this, with a decoded value, and only with a `save`.
        $.run(Command.match(save!(value as T), {
          onSuccess: (result) =>
            FormMessage.Saved({
              result,
              answer: Predicate.isFunction(followInitial) ? followInitial(result, value as T) : undefined
            }),
          onFailure: ({ errors }) => FormMessage.Refused({ errors })
        })),
      ChangedInitial: ($) => {
        const { saving, session } = $.model
        // A page that read the values before the save says nothing new.
        if (saving) {
          return $.evolve({ newer: isBaseline(root, session.state, $.props.initial) ? undefined : "while saving" })
        }
        if (isStart(root, session.state, $.props.initial)) return $.evolve({ newer: undefined })
        const next = settled({ ...$.model, newer: "before the save" }, $.props)
        return next.newer === undefined
          ? $.evolve({ ...next, rejected: [], refused: false, missing: [], removed: undefined })
          : $.evolve(next)
      },
      // In another window or tab, people are still in the control: they come back to it.
      LostFocus: ($) =>
        $.model.typing || $.model.newer !== undefined
          ? $.run(IsGone.make().pipe(Command.map((isGone) => FormMessage.LeftControl({ isGone }))))
          : $.model,
      // The form waits until now for people who undid their edits by hand, or wrote the same value in another way, so
      // no text changes under their fingers. A save, and its refusal, take the focus away without them.
      LeftControl: ($, { isGone }) => {
        const { movingFocus, newer, saving, session } = $.model
        if (!isGone || saving || movingFocus) return $.model
        if (newer === undefined || isDirty(session.state)) return $.evolve({ typing: false })
        return $.evolve(taken(settled({ ...$.model, typing: false }, $.props), $.model))
      },
      MovedFocus: ($) => $.evolve({ movingFocus: false }),
      ClickedReset: ($) => $.evolve(restarted(startAgain($.model, $.props), $.model)),
      DiscardedChanges: ($) =>
        $.props.askBeforeLeaving === false ? $.model : $.evolve(restarted(startAgain($.model, $.props), $.model)),
      ClickedClear: ($) => $.evolve(restarted(clearSession(root, $.model.session), $.model)),
      Saved: ($, { answer, result }) => {
        const { newer, sent, starts } = $.model
        const session = sent === undefined
          ? $.model.session
          : { ...$.model.session, state: saved($.model.session.state, sent) }
        // One from before the save lacks what people saved.
        const next: Start = { session, newer: newer === "while saving" ? newer : undefined, starts, typing: false }
        // An `initial` that came meanwhile may be newer than the answer, and an edit made meanwhile stays.
        // SAFETY: `ShownSaving` puts in `answer` what `followInitial` returned.
        const start = sent === undefined || answer === undefined || next.newer !== undefined || isDirty(session.state)
          ? settled(next, $.props)
          : startFrom(session, starts, answer as Initial<E>)
        return $.evolve({ saving: false, sent: undefined, ...start }).emit(submitted({ result }))
      },
      Refused: ($, { errors }) => {
        const refused = $.model.sent !== undefined
        const rejected = refused ? errors : []
        const summary = rejected.length > 0 ? summaryOf($.collected) : undefined
        // The error of a field is about the value people sent, so that value waits until they leave.
        const typing = $.model.typing || rejected.some(({ path }) => path !== "")
        const next = settled({ ...$.model, typing }, $.props)
        return $.evolve({ saving: false, sent: undefined, rejected, refused, ...next, movingFocus: true })
          .run(FocusRejected.make({ summary }).pipe(Command.map(() => FormMessage.MovedFocus())))
      }
    },
    parts: (p, model): FormParts<T, E> & Fields<Name, E> => {
      const { saving, session } = model
      const form = share(model, p.collected, p.props, p.reads)
      const { rowKeys } = session.state
      const { class: shared, ...mark } = marked(classes, "submit")
      const submit = p.part("button", (b) =>
        b.ref(SubmitButton).attrs({
          ...mark,
          type: "submit",
          "aria-disabled": saving ? "true" : undefined,
          "data-loading": saving ? "" : undefined
        })
          // A field that is left can draw an error above the button and move it from under the pointer, and the click
          // is lost. So the field is left only after the click. Enter in a field clicks too, without a pointer.
          .on("mousedown", () => undefined, { preventDefault: "always" })
          .on("click", ({ pointerType }) => pointerType === "" ? undefined : FormMessage.PressedSubmit()))
      const rowParts = rowPartsFor(p, form, classes, {
        added: (path) => FormMessage.AddedRow({ path }),
        removed: (path) => FormMessage.RemovedRow({ path })
      }, form.summary ?? p.id("rows"))
      return {
        ...nameIn<Name, E>(name),
        root: postedByDefault(
          p.part("form", (b) => {
            const form = b.ref(Root).attr("novalidate", "").on("submit", FormMessage.SubmittedForm())
            if (followInitial === false) return form
            return form.on("focusout", ({ within }) =>
              within ? FormMessage.LeftControl({ isGone: true }) : FormMessage.LostFocus())
          })
        ),
        submit: replaceable(submit, shared),
        reset: p.part("button", (b) => b.attr("type", "button").on("click", FormMessage.ClickedReset())),
        clear: p.part("button", (b) => b.attr("type", "button").on("click", FormMessage.ClickedClear())),
        field: (path: string, { validateOnBlur }: { readonly validateOnBlur?: boolean | undefined } = {}) => {
          const name = indexPath(rowKeys, path) ?? path
          const { errors, label, required, value: held } = readField(form, name)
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
                .attrs(controlAttrs(state, { ...ids, hintId: p.id("hint", path), tipId: p.id("tip", path) }, name))
                .attr("type", "text")
                .disabled(saving)
                .value(value)
                .on("input", ({ value }) => FormMessage.ChangedField({ path, value, typed: true }))
              return guides(path, validateOnBlur) ? control.on("blur", FormMessage.LeftField({ path })) : control
            })
          }
        },
        // SAFETY: the core returns one of the tags the schema gives the union at `path`.
        tag: ((path = "") => {
          const index = indexPath(rowKeys, path)
          return index === undefined ? null : tagAt(root, session.state.draft, index)
        }) as TagPart<E>,
        // SAFETY: only the type of a row's path changes, from the text that holds its key.
        array: <const P extends string>(path: P) => rowParts(path) as ListParts<`${P}.${number}`>,
        // SAFETY: the core starts the draft from the schema and writes only at its paths.
        values: withoutPending(session.state.draft) as RootDraft<T, E>,
        isDirty: isDirty(session.state),
        isValid: form.isValid,
        submitted: session.state.submitted,
        saving
      }
    }
  })

  return { Form, readField, root, i18nNamespace: options.i18nNamespace }
}

export type Made<Name extends string, T, E, A, R> = ReturnType<typeof formFor<Name, T, E, A, R>>
