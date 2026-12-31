/** Saving. The form is busy until the command answers, and what the server refuses shows on its field. */
import { Effect, Option, Schema } from "effect"
import { Command, Component, Renderer } from "effect/ui"
import { Html } from "effect/ui/html"
import { FormFocusInvalid } from "effect/ui/kit"
import { contains } from "../core/path.ts"
import type { Found } from "../core/form/check.ts"
import { ask, fromSpec, type Inside, type Message, type Model, Root, type Spec, type Step } from "./form.ts"

interface Rejection {
  readonly path: string
  readonly message: string
}

const isTexts = Schema.is(Schema.Array(Schema.String))

/** What the server refused, but not on a field that changed since. */
const refusals = ({ at, edited }: Model): ReadonlyArray<Found> =>
  Object.entries(at["refused"] ?? {}).flatMap(([path, messages]) => {
    const isChanged = edited.some((one) => contains(one, path) || (path !== "" && contains(path, one)))
    return isChanged || !isTexts(messages) ? [] : messages.map((message) => ({ path, message, issues: [] }))
  })

/** After an answer. A new one replaces what was refused before. */
const idle = (model: Model, errors: ReadonlyArray<Rejection> = []): Model => {
  const refused: Record<string, ReadonlyArray<string>> = {}
  for (const { message, path } of errors) refused[path] = [...refused[path] ?? [], message]
  return { ...model, busy: false, at: { ...model.at, refused } }
}

const SubmitButton = Html.ref("OmegaForm.submit", "button")

/** Moves the focus when the page lost it, or when `isDue`. */
const moveFocus = (
  isDue: (form: HTMLFormElement, active: Element | null, button: HTMLButtonElement) => boolean,
  move: (button: HTMLButtonElement) => Effect.Effect<unknown, never, Renderer.Refs>
) =>
  Effect.gen(function*() {
    const refs = yield* Renderer.Refs
    const form = Option.getOrUndefined(yield* refs.lookup(Root))
    const button = Option.getOrUndefined(yield* refs.lookup(SubmitButton))
    if (form !== undefined && button !== undefined && "ownerDocument" in button) {
      const { activeElement, body } = button.ownerDocument
      // SAFETY: the button is on the page, so its root is the document or a shadow root.
      const { activeElement: active } = button.getRootNode() as Document | ShadowRoot
      if (activeElement === null || activeElement === body || isDue(form, active, button)) yield* move(button)
    }
    return Component.noop
  })

const FocusSubmit = Command.make("OmegaForm.focusSubmit", {}, () =>
  moveFocus(
    (form, active) => active !== null && active.matches(":disabled") && Node.prototype.contains.call(form, active),
    (button) => Effect.sync(() => button.focus())
  ))

const FocusRefused = Command.make("OmegaForm.focusRefused", {}, () =>
  moveFocus((_, active, button) => active === button, () => FormFocusInvalid.make({ ref: Root }).effect))

const answered: Step<{ readonly sent: unknown; readonly result: unknown }> = (model, { result, sent }) => ({
  model: { ...idle(model), baseline: sent },
  submitted: { value: result }
})

const failed: Step<ReadonlyArray<Rejection>> = (model, errors) => ({
  model: idle(model, errors),
  run: [FocusRefused.make()]
})

type Save = (value: never) => Command.Unmatched<unknown, { readonly errors: ReadonlyArray<Rejection> }, never, "Effect">

/** Saves the values once they are right. */
export const withSave = <F extends { readonly form: Spec }>({ form }: F, save: Save): F => {
  const send: Step<{ readonly sent: unknown; readonly value: unknown }> = (model, { sent, value }) => ({
    model,
    run: [
      // SAFETY: the types of `withSave` say that it takes what the form's schema makes.
      Command.match(save(value as never), {
        onSuccess: (result) => ask(answered, { sent, result }),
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
      const sent = rest.model.draft
      return {
        model: { ...idle(rest.model), busy: true },
        run: [FocusSubmit.make().pipe(Command.map((): Message => ask(send, { sent, value: submitted.value })))]
      }
    },
    found: (model, spec) => [...form.found(model, spec), ...refusals(model)]
  }) as never
}

/** The submit button. It keeps the focus while saving, so it is never `disabled`. */
export const submit = ({ model: { busy }, page }: Pick<Inside, "model" | "page">) =>
  page.part("button", (b) =>
    b.ref(SubmitButton).attrs({
      type: "submit",
      "aria-disabled": busy ? "true" : undefined,
      "data-loading": busy ? "" : undefined
    }))
