/** What the parts of a form are to a page. Only types, apart from the name a form has in them. */
import type { Types } from "effect"
import type { Command, Component, View } from "effect/ui"
import type { Posted } from "../core/form/posted.ts"
import type { At, Path } from "../core/path.ts"
import type { Holds, Initial, Listed, RootDraft, Tagged, TagOf } from "../core/shape.ts"
import type { TransInput } from "../core/trans.ts"
import type { replaceable } from "./classes.ts"
import type { FormKey, Spec, Untold } from "./form.ts"
import type { Rejected } from "./rejected.ts"

type Replaceable<Tag extends string> = ReturnType<typeof replaceable<Tag, never>>

export type RowPart<Path extends string = string> = {
  /** Stays the same when other rows are removed. `root` already sets it. */
  readonly key: string
  /** Zero-based, for a title or to read `values.people?.[index]`. It changes when an earlier row is removed. */
  readonly index: number
  /**
   * For `Input`, `array`, `tag` and `write`: `` Input(h, `${row.path}.name`) ``. It holds the row's key, not its index,
   * so don't use it to read `values`.
   */
  readonly path: Path
  /** The container of the row: `row.root(h.fieldset)`. It becomes a group named by `title`. */
  readonly root: Replaceable<string>
  /** The title of the row, such as "Person 2". Required: it names `root` and `remove`. */
  readonly title: Replaceable<string>
  /** The button that removes the row. Write only the verb: screen readers add the title, "Remove Person 2". */
  readonly remove: Replaceable<"button">
}

export type ListParts<Path extends string = string> = {
  readonly rows: ReadonlyArray<RowPart<Path>>
  /** The error of the list itself, such as "Add at least 2". It renders nothing if there is no error. */
  readonly error: OptionalPart
  /** The button that adds an empty row at the end. Render it even at the maximum: submitting reports what to fix. */
  readonly add: Replaceable<"button">
}

/** The parts of a struct that can be missing. */
export type SectionParts = {
  /** Whether it is there. Render `root` when it is, and `add` when it isn't. */
  readonly exists: boolean
  /** The button that adds it, with the starting values of its schema. */
  readonly add: Replaceable<"button">
  /** Its container: `address.root(h.fieldset)`. */
  readonly root: Replaceable<string>
  /** Its title. Required: it names `remove`. */
  readonly title: Replaceable<string>
  /** The button that takes it away, with what people wrote in it. Write only the verb: screen readers add the title. */
  readonly remove: Replaceable<"button">
}

type OptionalPart =
  & (<B extends View.PartTarget<string>>(element: B) => ReturnType<B["attr"]> | null)
  & Pick<Replaceable<string>, "~R">

export type SaveWith<T, A, R> = (value: T) => Command.Unmatched<A, Rejected, R, "Effect">

export interface TagPart<E> {
  (...root: [TagOf<NonNullable<E>>] extends [never] ? [never] : []): TagOf<NonNullable<E>> | null
  <const P extends Path<E>>(path: P & Tagged<E, P>): TagOf<NonNullable<At<E, P>>> | null
}

export interface Props<E> {
  /**
   * The starting values, encoded. Any field may be omitted. Changing `initial` alone has no effect, unless the form
   * follows it. To show another record, change the `key` of the form.
   */
  readonly initial?: Initial<E> | undefined
}

export interface PostedProps {
  /**
   * The form as the browser posted it, from `read`: it draws what people typed, with the errors. It takes the place of
   * `initial`.
   */
  readonly from?: Posted | undefined
}

export interface LeavingProps {
  /**
   * `false` for a form with nothing to lose, such as a search: a `Leaving` above it doesn't ask for its changes, and
   * discarding leaves it alone.
   */
  readonly askBeforeLeaving?: boolean | undefined
}

export interface FormProps<E> extends Props<E>, PostedProps, LeavingProps {
  /** The messages of this form. They go over the `trans` of `init` and `extend`, one message at a time. */
  readonly trans?: TransInput | undefined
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

/** What the components in a form read it by. The types keep the forms apart by their names. */
export type Key<Name extends string> = Component.SharedKey<
  Name,
  Component.Shared.Value<typeof FormKey>,
  Component.Shared.Receives<typeof FormKey>,
  Component.Shared.Report<typeof FormKey>
>

/** What a form tells the page: the value people submitted. */
export type Event<T> = { readonly _tag: "Submitted"; readonly value: T }

/** What the view of a form gets: the form's elements, its state and its fields. Other modules give the rest. */
export interface View<Name extends string, T, E> extends
  Pick<FormParts<T, E>, "root" | "submit" | "values" | "isDirty" | "submitted" | "saving">,
  Fields<Name, E, T>
{}

/** The form in its view, for what only is there: its rows, its state and its buttons. */
export interface InView<Name extends string, E, T> extends Fields<Name, E, T> {
  readonly root: unknown
}

/**
 * A form of a `T`, edited as an `E`: a component for your view, which also says what its fields are. `Submitted` has an
 * `A`: the `T`, or what saving it answered.
 */
export interface Form<Name extends string, T, E, A = T, R = never, Given = Props<E>> extends
  Component.Headless<
    Given,
    Event<A>,
    View<Name, T, E>,
    R,
    Component.Shared.Receives<Key<Name>>,
    Component.Shared<Name>,
    Component.Shared.Value<Key<Name>>,
    Component.Shared.Report<Key<Name>>
  >,
  Fields<Name, E, T>
{
  readonly form: Spec
}

interface Any {
  readonly form: Spec
}

/** The form of a type, which may not have its texts yet. */
type Whole<F> = F extends Untold<infer Inner> ? Inner : F

/** What the schema of a form makes. */
export type ValueOf<F> = Whole<F> extends Fields<infer _Name, infer _E, infer T> ? T : never

/** The starting values of a form. */
export type InitialOf<F> = Whole<F> extends Fields<infer _Name, infer E, infer _T> ? Initial<E> : never

/** What a form gives with `Submitted`. */
export type AnswerOf<F> = Whole<F> extends Form<infer _Name, infer _T, infer _E, infer A, infer _R, infer _Props> ? A
  : never

/** The form with more props. */
export type WithProps<F extends Any, More> = F extends Untold<infer Inner extends Any> ? Untold<WithProps<Inner, More>>
  : F extends Form<infer Name, infer T, infer E, infer A, infer R, infer Props> ? Form<Name, T, E, A, R, Props & More>
  : F

/** The form with one more thing it needs above it. */
export type Needing<F, R> = [R] extends [never] ? F
  : F extends Form<infer Name, infer T, infer E, infer A, infer Before, infer Props>
    ? Form<Name, T, E, A, Before | R, Props>
  : F

/** The form whose `Submitted` has what saving answered. */
export type Saved<F extends Any, A, R> = F extends Untold<infer Inner extends Any> ? Untold<Saved<Inner, A, R>>
  : F extends Form<infer Name, infer T, infer E, infer _A, infer Before, infer Props>
    ? Form<Name, T, E, A, Before | R, Props>
  : F
