/** The smallest form: it starts from a schema, takes edits, and checks on submit. The rest a page names adds itself. */
import { Effect, Equal, Option, type Pipeable, Result, Schema, type SchemaAST as AST } from "effect"
import { Command, Component, Renderer, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { memoize } from "effect/Function"
import { FormFocusInvalid } from "effect/ui/kit"
import type * as Public from "./types.ts"
import type { Fill } from "../core/form/blank.ts"
import { checkFor, type Found } from "../core/form/check.ts"
import { start, write } from "../core/form/draft.ts"
import { begin, changed, type Model, pathIn, pathsOf, type Reads, type Rules, wrongIn } from "../core/form/model.ts"
import type { Selection } from "../core/form/outline.ts"
import type { Words } from "../core/form/words.ts"
import type { Params } from "../core/trans.ts"
import type { Classes, Dress } from "./classes.ts"
import type { Generated } from "./autogen.ts"
import type { DrawWith, Wrap } from "./input.ts"
import { LeavingKey, type Unsaved } from "./unsaved.ts"

export { changed, type Model, pathIn }

/** What a step answers: the next state, and what to do then. */
export interface Next<R = never> {
  readonly model: Model
  readonly run?: ReadonlyArray<Command.Command<Message | Component.Noop, R>>
  readonly submitted?: { readonly value: unknown }
}

/** What a part of the page does to the form it is in. It comes with the message, so the form needn't know it. */
export type Step<V, R = never> = (model: Model, value: V, form: Spec, props?: {}) => Next<R>

/** A form as data. A `with…` function gives it back with one thing changed. */
export interface Spec extends Rules {
  readonly name: string
  readonly key: FormKey
  readonly submit: Step<undefined>
  /** Takes the secrets out of what the form starts from. A form without it has none. */
  readonly open?: <V>(initial: V) => V
  /** The state it starts with. */
  readonly begin: (props: Page["props"], form: Spec) => Model
  readonly props?: Schema.Struct.Fields
  /** How the state goes from the server to the browser. Without it, only what JSON says as it is. */
  readonly state?: Schema.Codec<Model>
  /** What a `Leaving` above it hears, and what happens when people leave their changes. */
  readonly leaving?: {
    readonly report: (model: Model, props: {}, id: IdOf) => Unsaved
    readonly onChange: () => Message
  }
  /** People land on it after a refused submit, and its entries take them to each field. */
  readonly summary?: {
    readonly id: string
    readonly focus: () => ReadonlyArray<Command.Command<Component.Noop>>
  }
  readonly classes?: Classes
  /** Gives a part of the page its class. */
  readonly dress?: Dress
  /** The values as a page reads them. */
  readonly values?: Reads
  /** What else the component reads, and the form with what comes from there and from its props. */
  readonly reads?: {}
  readonly live?: (form: Spec, props: {}, reads: {}) => Spec
  /** Draws what is around a control in another way. */
  readonly wrap?: Wrap
  /** The id of the control at a path, when the app says it. */
  readonly idOf?: (path: string) => string
  /** Draws an input, with what the form adds to it. */
  readonly draw?: DrawWith
  /** Does more in each step. */
  readonly through?: <V, R>(step: Step<V, R>) => Step<V, R>
  /** What to do when the props change. */
  readonly onProps?: (props: Page["props"], previous: Page["props"]) => Message | undefined
  /** What to do when the submit button is clicked, before the submit. */
  readonly onPress?: (click: { readonly pointerType: string }) => Message | undefined
  /** What to do when the focus leaves a control, and `within` when it stays in the form. */
  readonly onLeave?: (left: { readonly within: boolean }) => Message | undefined
  /** Whether `Posted.read` can read what the browser posts. */
  readonly takesPosts?: true
  /** What is wrong and shows. */
  readonly found: (model: Model, form: Spec) => ReadonlyArray<Found>
  /** The draft without the rows a submit leaves out. */
  readonly filled?: Fill
  /** Whether a field that isn't on the page has no value. */
  readonly lacks?: (model: Model) => boolean
  /** What it says about it, with the words of the input at that path. */
  readonly say?: (found: Found, model: Model, form: Spec, words?: Words) => string | undefined
  readonly texts?: (key: string, params?: Params, words?: Words) => string | undefined
}

/** What an input or a summary brings along, as a `with…` function would add it. */
export type Brings = (form: Spec, from: Report, page: Page) => Spec

/** All that is on the page of a form. */
export interface Page {
  readonly parts: ReadonlyArray<Report>
  readonly props: { readonly initial?: unknown }
}

/** The id of an element of a component. */
export type IdOf = (name: string) => string

/** What an input or a summary says about itself to its form. */
export interface Report {
  /** Empty for a summary. */
  readonly path: string
  readonly label?: string | undefined
  readonly id: string
  // Compared on every draw, so nothing here may be made anew by one.
  readonly kit: {
    readonly brings?: Brings
    readonly words?: Words
    /** The row numbers a summary adds to a label given to the input. */
    readonly rows?: "all" | "outer"
    /** Whether a part that draws fields by itself leaves out the one with that name. */
    readonly leavesOut?: (selection: Selection) => (name: string, ast: AST.AST) => boolean
  }
  /** What a part that draws fields by itself leaves out, and its labels. */
  readonly generated?: Generated
  /** Where it draws another input, for which its own `rows` count. */
  readonly around?: string
}

interface Given {
  readonly props: {}
  readonly reads: {}
}

const lively = (form: Spec, { props, reads }: Given) => form.live?.(form, props, reads) ?? form

/** A form with what the parts on the page bring, each once. */
export const using = (form: Spec, page: Page) =>
  [...new Map(page.parts.map((part) => [part.kit.brings, part]))]
    .reduce<Spec>((made, [brings, part]) => brings?.(made, part, page) ?? made, form)

/** A submit is a step too: the one of the form. An enum of `UiSchema` would bring its matching along. */
export const Message = Schema.TaggedStruct("Asked", {
  step: Schema.declare((_): _ is Step<never> => true),
  value: Schema.Unknown
})
export type Message = typeof Message.Type

// SAFETY: the form hands the value back to the step it came with.
export const ask = <V, R>(step: Step<V, R>, value: V): Message => Message.make({ step: step as never, value })

export interface Shared {
  /** The inputs on the page, and the summary. */
  readonly parts: ReadonlyArray<Report>
  readonly model: Model
  readonly form: Spec
  readonly found: ReadonlyArray<Found>
}

/** What the small form gives the parts of other modules. */
export interface Inside extends Omit<Shared, "parts"> {
  readonly page: Pick<Component.PartsHelper<Message, unknown, Html.Elements>, "part" | "id">
}

// SAFETY: only inputs report.
const Reports = Schema.Any as Schema.Codec<Report>

// SAFETY: only the form makes the value, and nothing reads it from outside the page.
const Shares = Schema.Any as Schema.Codec<Shared>

export type FormKey = Component.SharedKey<"OmegaForm", Shared, Message, Report>

const keyOf = (name: string): FormKey =>
  Component.sharedKey({
    // SAFETY: a name exists only in the types, where `make` has it.
    name: name as "OmegaForm",
    schema: Shares,
    message: Message,
    receives: ["Asked"],
    reports: Reports
  })

/** Makes a component once for each form, so that inside another form it still reads its own. */
export const perForm = <C extends {}>(make: (key: FormKey) => C) => {
  const made = memoize(make)
  // SAFETY: a form and the form in its view both have it, and the types of a page don't say so.
  return (form: {}) => made((form as { readonly form: Spec }).form.key)
}

/** A step on a field, wherever its row is now. When the row is gone, so is what the step is about. */
export const within = <V extends { readonly path: string }, R = never>(step: Step<V, R>): Step<V, R> =>
  (model, edit, form, props) => {
    const path = pathIn(model, edit.path)
    return path === undefined ? { model } : step(model, { ...edit, path }, form, props)
  }

export const change = /* @__PURE__ */ within<{ readonly path: string; readonly value: unknown }>(
  (model, { path, value }, form) => ({
    model: changed(form, model, write(form.ast, model.draft, path, value, form.choose), path)
  })
)

/** People left a control that is checked at once. */
export const leave = /* @__PURE__ */ within<{ readonly path: string }>((model, { path }, form) => ({
  model: model.edited.includes(path)
    ? { ...model, checked: true, shown: pathsOf(wrongIn(form, model.draft, [...model.shown, path])) }
    : model
}))

/** For what the types can't rule out. Better no page than a wrong value. */
export const stop = ({ name }: Spec, why: string): never => {
  throw new Error(`OmegaForm ${name}: ${why}`)
}

export const Root = Html.ref("OmegaForm", "form")

/** It keeps the focus while the form saves, so it is never `disabled`. */
export const SubmitButton = Html.ref("OmegaForm.submit", "button")

/** Does something with an element of the form. No DOM in a test host. */
export const withElement = <E extends HTMLElement>(name: string, ref: Renderer.Ref<E>, act: (element: E) => void) =>
  Command.make(name, {}, () =>
    Renderer.Refs.use((refs) => refs.lookup(ref)).pipe(
      Effect.map(Option.map((element) => "ownerDocument" in element && act(element))),
      Effect.as(Component.noop)
    ))

/** Without a control to fix, people go to the first list with an error: a button can't be `aria-invalid`. */
const FocusList = withElement("OmegaForm.focusList", Root, (form) => {
  // SAFETY: the marks are on HTML elements only. The method comes from the prototype because a control called
  // `querySelector` would shadow it on the form.
  const first = (mark: string) => Element.prototype.querySelector.call(form, mark) as HTMLElement | null
  if (first("[aria-invalid=true]") === null) first("[data-invalid]")?.focus()
})

/** What the parts on the page bring can change what a submit does. */
export const submitNow: Step<undefined> = (model, _, form, props) => form.submit(model, undefined, form, props)

/** Leads people to what is wrong. */
export const toWrong = ({ summary }: Spec) =>
  summary?.focus() ?? [FocusList.make(), FormFocusInvalid.make({ ref: Root })]

/** The submit of a form that only checks its values. */
const submitted: Step<undefined> = (model, _, form) =>
  Result.match(form.check(model.draft, true), {
    onSuccess: (value): Next => ({
      model: { ...model, submitted: true, checked: true, shown: [], edited: [] },
      submitted: { value }
    }),
    onFailure: (found): Next => ({
      model: { ...model, submitted: true, checked: true, shown: pathsOf(found) },
      run: toWrong(form)
    })
  })

/** Until the code runs the browser submits the form itself, and its default, GET, writes the values in the address. */
const postedByDefault = <R>(part: View.Part<"form", [], R>) =>
  View.wrapPart(part, <B extends View.PartTarget<"form">>(element: B): ReturnType<B["attr"]> =>
    // SAFETY: a builder's `attr` returns the same builder. HTML ignores the case of a name.
    part(View.isElementBuilder(element) && Object.keys(element.elementAttrs).some((name) => name.toLowerCase() === "method")
      ? element
      : element.attr("method", "post") as B))

const Submitted = Schema.TaggedStruct("Submitted", { value: Schema.Unknown })

const asJson = /* @__PURE__ */ Schema.Json.annotate({ message: "It needs Form.withHydration" })

const component = (form: Spec) =>
  Html.component({
    // SAFETY: a name exists only in the types, where `make` has it.
    name: form.name as "OmegaForm",
    props: Schema.Struct({ initial: Schema.optional(Schema.Unknown), ...form.props }),
    // SAFETY: only the way to the browser asks this schema, and it refuses what would arrive as something else.
    model: form.state ?? (asJson as never),
    message: Message,
    events: Submitted,
    shares: {
      key: form.key,
      schema: Shares,
      value: ($): Shared => {
        const now = lively(form, $)
        const used = using(now, { parts: $.collected, props: $.props })
        return { parts: $.collected, model: $.model, form: now, found: used.found($.model, used) }
      },
      receives: ["Asked"],
      collects: { schema: Reports }
    },
    reads: {
      ...form.reads,
      leaving: {
        provider: LeavingKey,
        optional: true,
        report: () => stop(form, "it needs Leaving.withQuestion"),
        ...form.leaving
      }
    },
    restore: false
  }).make({
    onPropsChange: form.onProps,
    init: ($) => {
      if (form.say === undefined) stop(form, "it needs Form.withMessages")
      return form.begin($.props, form)
    },
    update: ($, message) => {
      // SAFETY: a step comes with the value it takes.
      const value = message.value as never
      const now = using(lively(form, $), { parts: $.collected, props: $.props })
      const { model, run = [], submitted } = (now.through?.(message.step) ?? message.step)($.model, value, now, $.props)
      const next = $.set(model).run(...run)
      return submitted === undefined ? next : next.emit(Submitted.make(submitted))
    },
    parts: (p, model) => {
      const used = using(lively(form, p), { parts: p.collected, props: p.props })
      const submit = p.part("button", (b) =>
        b.ref(SubmitButton).attrs({
          "data-omega-form": "submit",
          type: "submit",
          "aria-disabled": model.busy ? "true" : undefined,
          "data-loading": model.busy ? "" : undefined
        })
          // A field that is left can draw an error above the button and move it from under the pointer, and the click
          // is lost.
          .on("mousedown", () => undefined, { preventDefault: "always" })
          .on("click", (click) => used.onPress?.(click)))
      return {
        root: postedByDefault(p.part("form", (b) =>
          b.ref(Root).attr("novalidate", "").on("submit", ask(submitNow, undefined))
            .on("focusout", (left) => form.onLeave?.(left)))),
        /** For the parts of other modules. */
        page: p,
        model,
        form: used,
        found: used.found(model, used),
        values: used.values?.(model.draft) ?? model.draft,
        isDirty: !Equal.equals(model.draft, model.baseline),
        submitted: model.submitted,
        saving: model.busy,
        submit: form.dress?.(submit, "submit") ?? submit
      }
    }
  })

export const fromSpec = (form: Spec) => Object.assign(component(form), { form })

export type Form = ReturnType<typeof fromSpec>

/** A form that can't say yet what is wrong. No page draws it: its errors would have no words. */
export interface Untold<out F> extends Pipeable.Pipeable {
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
): Untold<Public.Form<Name, T, E>> => madeOf(name, schema) as never

const madeOf = <T, E>(name: string, schema: Schema.Codec<T, E>): Form =>
  fromSpec({
    name,
    key: keyOf(name),
    ast: schema.ast,
    check: checkFor(schema),
    begin: ({ initial }, { ast, open }) => begin(start(ast, open?.(initial) ?? initial)),
    submit: submitted,
    found: ({ draft, shown }, form) => wrongIn(form, draft, shown)
  })
