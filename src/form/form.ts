/** The smallest form: it starts from a schema, takes edits, and checks on submit. The rest a page names adds itself. */
import { Effect, Equal, Option, Result, Schema, type SchemaAST as AST } from "effect"
import { Command, Component, Renderer, UiSchema, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { FormFocusInvalid } from "effect/ui/kit"
import type * as Public from "../Form.ts"
import { type Check, checkFor, type Found } from "../core/form/check.ts"
import { write } from "../core/form/draft.ts"
import { plain } from "../core/form/json.ts"
import { begin, changed, indexed, type Model, pathsOf, wrongIn } from "../core/form/model.ts"
import { secretIn } from "../core/form/read.ts"
import type { Words } from "../core/form/words.ts"
import type { Params } from "../core/trans.ts"

export { changed, indexed, type Model }

/** What a step answers: the next state, and what to do then. */
export interface Next<R = never> {
  readonly model: Model
  readonly run?: ReadonlyArray<Command.Command<Message | Component.Noop, R>>
  readonly submitted?: { readonly value: unknown }
}

/** What a part of the page does to the form it is in. It comes with the message, so the form needn't know it. */
export type Step<V, R = never> = (model: Model, value: V, form: Spec) => Next<R>

/** A form as data. A `with…` function gives it back with one thing changed. */
export interface Spec {
  readonly name: string
  readonly ast: AST.AST
  readonly check: Check<unknown>
  readonly submit: Step<undefined>
  /** What is wrong and shows. */
  readonly found: (model: Model, form: Spec) => ReadonlyArray<Found>
  /** What it says about it, with the words of the input at that path. */
  readonly say?: (found: Found, model: Model, form: Spec, words?: Words) => string | undefined
  readonly texts?: (key: string, params?: Params, words?: Words) => string | undefined
}

export const Message = UiSchema.TaggedEnum({
  /** A submit is a step too: the one of the form. */
  Asked: { step: Schema.declare((_): _ is Step<never> => true), value: Schema.Unknown }
})
export type Message = typeof Message.Type

// SAFETY: the form hands the value back to the step it came with.
export const ask = <V, R>(step: Step<V, R>, value: V) => Message.Asked({ step: step as never, value })

export interface Shared {
  readonly model: Model
  readonly form: Spec
  readonly found: ReadonlyArray<Found>
}

/** What the small form gives the parts of other modules. */
export interface Inside extends Shared {
  readonly page: Pick<Component.PartsHelper<Message, unknown, Html.Elements>, "part" | "id">
}

export const FormKey = Component.sharedKey({
  name: "OmegaForm",
  // SAFETY: only the form makes the value, and nothing reads it from outside the page.
  schema: Schema.Any as Schema.Codec<Shared>,
  message: Message,
  receives: ["Asked"],
  reports: Schema.Any
})

export const change: Step<{ readonly path: string; readonly value: unknown }> = (model, { path, value }, form) => ({
  model: changed(form, model, write(form.ast, model.draft, path, value), path)
})

/** People left a control that is checked at once. */
export const leave: Step<string> = (model, path, form) => ({
  model: model.edited.includes(path)
    ? { ...model, shown: pathsOf(wrongIn(form, model.draft, [...model.shown, path])) }
    : model
})

/** For what the types can't rule out. Better no page than a wrong value. */
export const stop = ({ name }: Spec, why: string): never => {
  throw new Error(`OmegaForm ${name}: ${why}`)
}

export const Root = Html.ref("OmegaForm", "form")

/** The first control with an error. Only without one the first list: a button can't be `aria-invalid`. */
const FocusInvalid = Command.make("OmegaForm.focusInvalid", {}, () =>
  Renderer.Refs.use((refs) => refs.lookup(Root)).pipe(
    Effect.map(Option.map((form) => {
      if (!("ownerDocument" in form)) return
      // SAFETY: the marks are on HTML elements only. The method comes from the prototype because a control called
      // `querySelector` would shadow it on the form.
      const first = (mark: string) => Element.prototype.querySelector.call(form, mark) as HTMLElement | null
      if (first("[aria-invalid=true]") === null) first("[data-invalid]")?.focus()
    })),
    Effect.andThen(FormFocusInvalid.make({ ref: Root }).effect)
  ))

/** The submit of a form that only checks its values. */
const submitted: Step<undefined> = (model, _, { check }) =>
  Result.match(check(model.draft), {
    onSuccess: (value): Next => ({ model: { ...model, submitted: true, shown: [], edited: [] }, submitted: { value } }),
    onFailure: (found): Next => ({
      model: { ...model, submitted: true, shown: pathsOf(found) },
      run: [FocusInvalid.make()]
    })
  })

/** Until the code runs the browser submits the form itself, and its default, GET, writes the values in the address. */
const postedByDefault = <R>(part: View.Part<"form", [], R>) =>
  View.wrapPart(part, <B extends View.PartTarget<"form">>(element: B): ReturnType<B["attr"]> =>
    // SAFETY: a builder's `attr` returns the same builder. HTML ignores the case of a name.
    part(View.isElementBuilder(element) && Object.keys(element.elementAttrs).some((name) => name.toLowerCase() === "method")
      ? element
      : element.attr("method", "post") as B))

const component = (form: Spec) => {
  const Events = UiSchema.TaggedEnum({ Submitted: { value: Schema.Unknown } })
  return Html.component({
    // SAFETY: a name exists only in the types, where `make` has it.
    name: form.name as "OmegaForm",
    props: Schema.Struct({ initial: Schema.optional(Schema.Unknown) }),
    model: plain<Model>(),
    message: Message,
    events: Events,
    shares: {
      key: FormKey,
      schema: FormKey.sharesSchema,
      value: ({ model }): Shared => ({ model, form, found: form.found(model, form) }),
      receives: ["Asked"],
      collects: { schema: Schema.Any }
    },
    restore: false
  }).make({
    init: ($) => {
      const secret = secretIn(form.ast)
      if (form.say === undefined) stop(form, "it has no texts. Add Form.withMessages")
      if (secret !== undefined) stop(form, `"${secret}" is a secret. Add Form.withSecrets`)
      return begin(form.ast, $.props.initial)
    },
    update: ($, message) => {
      // SAFETY: a step comes with the value it takes.
      const { model, run = [], submitted } = message.step($.model, message.value as never, form)
      const next = $.set(model).run(...run)
      return submitted === undefined ? next : next.emit(Events.Submitted(submitted))
    },
    parts: (p, model) => ({
      root: postedByDefault(p.part("form", (b) => b.ref(Root).attr("novalidate", "").on("submit", ask(form.submit, undefined)))),
      /** For the parts of other modules. */
      page: p,
      model,
      form,
      found: form.found(model, form),
      values: model.draft,
      isDirty: !Equal.equals(model.draft, model.baseline),
      submitted: model.submitted,
      submit: p.part("button", (b) => b.attr("type", "submit"))
    })
  })
}

export const fromSpec = (form: Spec) => Object.assign(component(form), { form })

export type Form = ReturnType<typeof fromSpec>

type Drawable<Name extends string, T, E> = Public.Form<Name, T, E> & { readonly form: Spec }

/** A form that can't say yet what is wrong. No page draws it: its errors would have no words. */
export interface Untold<out F> {
  (h: "This form has no texts. Give it some with Form.withMessages(form, Messages.english)"): never
  readonly form: Spec
  readonly "~Told"?: F
}

/** The form with its texts. */
export type Told<F> = F extends Untold<infer Form> ? Form : F

// SAFETY: the types of step 1, over the small form.
export const make = <const Name extends string, T, E>(
  name: Name,
  schema: Schema.Codec<T, E>
): Untold<Drawable<Name, T, E>> => madeOf(name, schema) as never

const madeOf = <T, E>(name: string, schema: Schema.Codec<T, E>): Form =>
  fromSpec({
    name,
    ast: schema.ast,
    check: checkFor(schema),
    submit: submitted,
    found: ({ draft, shown }, form) => wrongIn(form, draft, shown)
  })
