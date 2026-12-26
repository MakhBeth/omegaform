// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Effect, Schema } from "effect"
import { BrowserHost, Html, HtmlServer } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const Fields = Schema.Struct({ name: Schema.String, score: Schema.Number })
const italian: OmegaForm.Messages = {
  "form.optional": "opzionale",
  "signup.errors.closed": "Le iscrizioni sono chiuse",
  "signup.errors.taken": ({ email }) => `${email} ha già un account`
}

const app = OmegaForm.extend({ trans: "page" })

const Free = OmegaForm.make("Free", Fields)
const Needing = app.make("Needing", Fields)
// The bases that extend it keep it, with inputs or without.
const Later = app.extend({ classes: { label: "a" } }).extend({ inputs: { rating } }).make("Later", Fields)

const still = { init: () => null, update: ($: { readonly model: null }) => $.model }
const shell = { model: Schema.Null, message: Schema.Never } as const

const FreePage = Html.component({ name: "FreePage", ...shell }).make({
  ...still,
  view: (h) => Free.Form(h, { view: ({ root }) => root(h.form).children(Free.Input(h, "name")) })
})

const Forgotten = Html.component({ name: "Forgotten", ...shell }).make({
  ...still,
  view: (h) => Needing.Form(h, { view: ({ root }) => root(h.form).children(Needing.Input(h, "name")) })
})

const LaterForgotten = Html.component({ name: "LaterForgotten", ...shell }).make({
  ...still,
  view: (h) =>
    Later.Form(h, { view: ({ root }) => root(h.form).children(Later.Input(h, "score", { kind: "rating" })) })
})

// The form can be any number of components below.
const Given = Html.component({ name: "Given", ...shell }).make({
  ...still,
  view: (h) =>
    OmegaForm.Language(h, {
      props: { trans: italian },
      view: () => h.main(Forgotten(h, {}), LaterForgotten(h, {}), FreePage(h, {}))
    })
})

declare const element: HTMLElement

export const cases = () => {
  Effect.runFork(Effect.scoped(BrowserHost.mountEffect(FreePage, {}, element)))
  Effect.runFork(Effect.scoped(BrowserHost.mountEffect(Given, {}, element)))
  // @ts-expect-error a form that needs `Language`, without it
  Effect.runFork(Effect.scoped(BrowserHost.mountEffect(Forgotten, {}, element)))
  // @ts-expect-error also from a base that extends the one that asks for it
  Effect.runFork(Effect.scoped(BrowserHost.mountEffect(LaterForgotten, {}, element)))
  // @ts-expect-error also on the server
  Effect.runFork(HtmlServer.renderToHtml(Forgotten, {}))
}
