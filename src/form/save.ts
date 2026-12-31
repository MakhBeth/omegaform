/** Saving. The form is busy until the command answers, and what the server refuses shows on its field. */
import { Effect, Option } from "effect"
import { Command, Component, Renderer } from "effect/ui"
import { contains } from "../core/path.ts"
import type { Params } from "../core/trans.ts"
import type { Found } from "../core/form/check.ts"
import { ask, fromSpec, type Message, type Model, Root, type Spec, type Step, SubmitButton, toWrong } from "./form.ts"

interface Rejection {
  readonly path: string
  readonly message: string
  /** Of a text of the page, which says it in its own language. */
  readonly key?: string | undefined
  readonly params?: Params | undefined
}

/** What the server refused, but not on a field that changed since. */
const refusals = ({ at, edited }: Model, { texts }: Spec): ReadonlyArray<Found> =>
  Object.entries(at["refused"] ?? {}).flatMap(([path, all]) => {
    const isChanged = edited.some((one) => contains(one, path) || (path !== "" && contains(path, one)))
    if (isChanged) return []
    // SAFETY: only `failed` writes here.
    return (all as ReadonlyArray<Rejection>).map(({ key, message, params }) => ({
      path,
      message: (key === undefined ? undefined : texts?.(key, params)) ?? message,
      issues: []
    }))
  })

/** What the state keeps while it saves: `sent`, and after a refusal: `refused`. A reset forgets both. */
const keeping = (model: Model, busy: boolean, kept: Model["at"]): Model => {
  const { refused: _, saving: __, ...at } = model.at
  return { ...model, busy, at: { ...at, ...kept } }
}

const isSent = ({ at }: Model) => at["saving"] !== undefined

/** Moves the focus when the page lost it, or when `isDue`. */
const moveFocus = (
  isDue: (form: HTMLFormElement, active: Element | null, button: HTMLButtonElement) => boolean,
  move: (button: HTMLButtonElement) => Effect.Effect<Message | Component.Noop>
) =>
  Effect.gen(function*() {
    const refs = yield* Renderer.Refs
    const form = Option.getOrUndefined(yield* refs.lookup(Root))
    const button = Option.getOrUndefined(yield* refs.lookup(SubmitButton))
    if (form !== undefined && button !== undefined && "ownerDocument" in button) {
      const { activeElement, body } = button.ownerDocument
      // SAFETY: the button is on the page, so its root is the document or a shadow root.
      const { activeElement: active } = button.getRootNode() as Document | ShadowRoot
      if (activeElement === null || activeElement === body || isDue(form, active, button)) return yield* move(button)
    }
    return Component.noop
  })

export const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  moveFocus(
    (form, active) => active !== null && active.matches(":disabled") && Node.prototype.contains.call(form, active),
    (button) =>
      Effect.sync(() => {
        button.focus()
        return Component.noop
      })
  ))

const showing: Step<undefined, Renderer.Refs> = (model, _, form) => ({ model, run: toWrong(form) })

/** Unless people moved on while it saved. */
const FocusRefused = Command.make("OmegaForm.focusRefused", {}, () =>
  moveFocus((_, active, button) => active === button, () => Effect.succeed(ask(showing, undefined))))

const saved = { origin: { "": "saved" } }

const answered: Step<unknown> = (model, result) => ({
  model: { ...keeping(model, false, isSent(model) ? saved : {}), baseline: isSent(model) ? model.at["saving"]?.["sent"] : model.baseline },
  submitted: { value: result }
})

const failed: Step<ReadonlyArray<Rejection>> = (model, errors) => {
  const refused = Object.fromEntries(Map.groupBy(errors, ({ path }) => path))
  return { model: keeping(model, false, isSent(model) ? { refused } : {}), run: [FocusRefused.make()] }
}

type Save = (value: never) => Command.Unmatched<unknown, { readonly errors: ReadonlyArray<Rejection> }, never, "Effect">

/** Saves the values once they are right. */
export const withSave = <F extends { readonly form: Spec }>({ form }: F, save: Save): F => {
  const send: Step<unknown> = (model, value) => ({
    model,
    run: [
      // SAFETY: the types of `withSave` say that it takes what the form's schema makes.
      Command.match(save(value as never), {
        onSuccess: (result) => ask(answered, result),
        onFailure: ({ errors }) => ask(failed, errors)
      })
    ]
  })
  // SAFETY: only what a submit does changes.
  return fromSpec({
    ...form,
    submit: (model, _, spec) => {
      if (model.busy) return { model }
      const { submitted, ...rest } = form.submit(model, undefined, spec)
      if (submitted === undefined) return rest
      return {
        model: keeping(rest.model, true, { saving: { sent: rest.model.draft } }),
        run: [FocusSubmit.make().pipe(Command.map((): Message => ask(send, submitted.value)))]
      }
    },
    found: (model, spec) => [...form.found(model, spec), ...refusals(model, spec)]
  }) as never
}
