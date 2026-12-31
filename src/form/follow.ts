import { Effect, Equal, Option, Predicate, Result } from "effect"
import { dual } from "effect/Function"
import { Command, Component, Renderer } from "effect/ui"
import type { Model } from "../core/form/model.ts"
import { again, type Origin, startsIn } from "../core/form/starts.ts"
import { ask, fromSpec, type Message, type Next, type Page, Root, type Spec, type Step } from "./form.ts"
import { toEmpty } from "./reset.ts"
import type { AnswerOf, InitialOf, ValueOf } from "./types.ts"

interface Waiting {
  readonly newer?: "before the save" | "while saving" | undefined
  /** People are in a control whose text they changed. */
  readonly typing?: boolean
  /** How many commands still move the focus after a refusal: people don't leave a control by that. */
  readonly moving?: number
}

type Follow = (result: never, sent: never) => {} | undefined

type FollowOf<F> = (result: AnswerOf<F>, sent: ValueOf<F>) => InitialOf<F> | undefined

interface Options {
  /**
   * The answer of a save also takes the place of what people changed while it was sent. Without it, such a change
   * stays, and the form leaves the answer.
   */
  readonly answerWins?: boolean | undefined
}

type Props = Page["props"]

// SAFETY: only this module writes here.
const waitingIn = ({ at }: Model) => (at["follow"]?.[""] ?? {}) as Waiting

const waiting = (model: Model, now: Waiting): Model => ({
  ...model,
  at: { ...model.at, follow: { "": { ...waitingIn(model), ...now } } }
})

const isDirty = ({ baseline, draft }: Model) => !Equal.equals(draft, baseline)

const isBaseline = (form: Spec, { baseline }: Model, { initial }: Props) =>
  Equal.equals(form.begin({ initial }, form).draft, baseline)

/** Starts again. A list that stays the same keeps the keys of its rows, and so the focus in it. */
const startFrom = (form: Spec, model: Model, { initial }: Props, origin: { readonly ""?: Origin } = {}): Model => {
  const { draft } = form.begin({ initial }, form)
  const { refused = {} } = model.at
  const next = again(model, draft, origin, { isSame: Equal.equals })
  const { "": reason } = refused
  return {
    ...next,
    at: {
      ...next.at,
      // The reason of a refusal stays, but not on fields that now hold other values.
      ...(reason !== undefined && { refused: { "": reason } })
    }
  }
}

/** Takes the newest `initial` when nothing is unsaved and nobody is writing. */
const settled = (form: Spec, model: Model, { initial }: Props): Model => {
  const { newer, typing = false } = waitingIn(model)
  return newer === undefined || typing || isDirty(model) ? model : startFrom(form, model, { initial })
}

const changedInitial: Step<undefined> = (model, _, form, props: Props = {}) => {
  const isOld = isBaseline(form, model, props)
  // A page that read the values before the save says nothing new.
  if (model.busy === true) return { model: waiting(model, { newer: isOld ? undefined : "while saving" }) }
  if (isOld) return { model: waiting(model, { newer: undefined }) }
  const { refused: _refused, ...at } = model.at
  const next = settled(form, waiting({ ...model, at }, { newer: "before the save" }), props)
  // The form waits: what the server refused goes on standing there.
  return { model: waitingIn(next).newer === undefined ? next : waiting(model, { newer: "before the save" }) }
}

// The form waits until now for people who undid their edits by hand, or wrote the same value in another way, so no text
// changes under their fingers. A save, and its refusal, take the focus away without them.
const leftControl: Step<{ readonly isGone: boolean }> = (model, { isGone }, form, props: Props = {}) =>
  !isGone || model.busy === true || (waitingIn(model).moving ?? 0) > 0
    ? { model }
    : { model: settled(form, waiting(model, { typing: false }), props) }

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

const lostFocus: Step<undefined, Renderer.Refs> = (model) => {
  const { newer, typing = false } = waitingIn(model)
  return typing || newer !== undefined
    ? { model, run: [IsGone.make().pipe(Command.map((isGone) => ask(leftControl, { isGone })))] }
    : { model }
}

const movedFocus: Step<undefined> = (model) => ({
  model: waiting(model, { moving: Math.max(0, (waitingIn(model).moving ?? 0) - 1) })
})

/** The focus moves by itself after a refusal, until the last of its commands is done. */
const moving = <R>({ model, run = [], ...next }: Next<R>): Next<R> => ({
  ...next,
  model: waiting(model, { moving: run.length }),
  run: run.map((command) =>
    Command.map(command, (message): Message | Component.Noop =>
      message === Component.noop ? ask(movedFocus, undefined) : message)
  )
})

/** What people do in a control names its field. The page can write there as well, and says so. */
const isTyping = <V>(value: V) => Predicate.hasProperty(value, "path") && !Predicate.hasProperty(value, "byPage")

const answerOf = <A, T>(follow: Follow, result: A, sent: T) =>
  // SAFETY: the types of `withFollowInitial` say what it takes: what the save answered, and what it got.
  follow(result as never, sent as never)

const following = (follow: true | Follow, { answerWins = false }: Options): Spec["through"] & {} => (step) =>
  (model, value, form, props: Props = {}) => {
    const before = waitingIn(model)
    const next = step(model, value, form, props)
    // These take the new `initial` by themselves.
    if (step === changedInitial || step === leftControl) return next
    if (startsIn(next.model) > startsIn(model)) {
      if (before.newer === undefined || step === toEmpty) return next
      // From the newest `initial` when one is waiting, with nothing kept.
      const { rows = {}, starts = {} } = model.at
      return { ...next, model: startFrom(form, { ...model, busy: next.model.busy, at: { starts, rows } }, props) }
    }
    // The command of the lock isn't one that moves the focus.
    if (model.busy === "locked" && next.model.busy === false) {
      return { model: settled(form, waiting(next.model, { moving: 0 }), props) }
    }
    if (model.busy === true && next.model.busy !== true) {
      const isSent = model.at["saving"] !== undefined
      if (next.submitted === undefined) {
        // The error of a field is about the value people sent, so that value waits until they leave.
        const isField = Object.keys(next.model.at["refused"] ?? {}).some((path) => path !== "")
        const now = waiting(next.model, { typing: before.typing === true || isField })
        return moving({ ...next, model: settled(form, now, props) })
      }
      // One from before the save lacks what people saved.
      const newer = before.newer === "while saving" ? before.newer : undefined
      const now = waiting(next.model, { newer, typing: false })
      const sent = isSent && follow !== true ? form.check(model.at["saving"]?.["sent"]) : undefined
      const answer = sent !== undefined && Result.isSuccess(sent) && follow !== true
        ? answerOf(follow, next.submitted.value, sent.success)
        : undefined
      if (answer === undefined || (isDirty(now) && !answerWins)) return { ...next, model: settled(form, now, props) }
      // An `initial` that came meanwhile may be newer than the answer.
      return {
        ...next,
        model: newer === undefined
          ? startFrom(form, now, { initial: answer }, { "": "saved" })
          : startFrom(form, now, props)
      }
    }
    if ((before.moving ?? 0) > 0 && next.run !== undefined && !isTyping(value)) return moving(next)
    if (next.model === model && !isTyping(value)) return next
    const now = isTyping(value) ? waiting(next.model, { typing: true }) : next.model
    return { ...next, model: now.busy === true ? now : settled(form, now, props) }
  }

/**
 * Takes a changed `initial`. While something is unsaved, all of the form waits, also the fields nobody touched: it
 * takes the newest `initial` only after a save, a reset or undoing the edit. So a new revision number never stands
 * under an old text, and a save can't overwrite what somebody else changed.
 *
 * With a function it also starts from what `save` answered: it gets the answer and what was sent, and gives the new
 * `initial`, or `undefined` when the answer doesn't have it. With `answerWins` it does so also when people changed
 * something while it saved.
 */
export const withFollowInitial: {
  <F extends { readonly form: Spec }>(form: F, follow?: FollowOf<F>, options?: Options): F
  (): <F extends { readonly form: Spec }>(form: F) => F
  <F extends { readonly form: Spec }>(follow: FollowOf<F>, options?: Options): (form: F) => F
} = dual(
  (args) => Predicate.hasProperty(args[0], "form"),
  // SAFETY: the form takes and gives the same values.
  ({ form }: { readonly form: Spec }, follow: true | Follow = true, options: Options = {}) =>
    fromSpec({
      ...form,
      through: following(follow, options),
      onProps: ({ initial }, previous) =>
        Equal.equals(initial, previous.initial) ? undefined : ask(changedInitial, undefined),
      onLeave: ({ within }) => within ? ask(leftControl, { isGone: true }) : ask(lostFocus, undefined)
    }) as never
)
