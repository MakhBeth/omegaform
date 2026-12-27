// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { Effect, Schema } from "effect"
import { Atom } from "effect/reactivity"
import { Component, UiAtom } from "effect/ui"
import { BrowserHost, Html, HtmlServer } from "effect/ui/html"
import { OmegaForm } from "../../src/index.ts"
import { rating } from "./stars.ts"

const still = { init: () => null, update: ($: { readonly model: null }) => $.model }
const shell = { model: Schema.Null, message: Schema.Never } as const

const Fields = Schema.Struct({ name: Schema.String, score: Schema.Number })

type Language = "en" | "it"
const Shown = Schema.Struct({ language: Schema.Literals(["en", "it"]), compact: Schema.Boolean })

// What an app already has: one component that shares how it is shown, with the language in it.
const Settings = Html.component({
  name: "Settings",
  ...shell,
  props: Shown,
  shares: { value: ({ props }) => props, schema: Shown }
}).make(still)

const Other = Html.component({
  name: "Other",
  ...shell,
  shares: { value: () => 1, schema: Schema.Number }
}).make(still)

const Key = Component.sharedKey({ name: "Keyed", schema: Schema.Literals(["en", "it"]) })
const Headless = Html.component({ name: "Headless", ...shell }).make({ ...still, parts: () => ({}) })
const Members = UiAtom.family(Atom.family((_: string) => Atom.make("en")), { name: "Members", schema: Schema.String })
const Plain = Html.component({ name: "Plain", ...shell }).make({ ...still, view: (h) => h.p("") })

const texts: Readonly<Record<Language, OmegaForm.Messages>> = {
  en: {},
  it: { "form.optional": "opzionale", "signup.errors.taken": ({ email }) => `${email} ha già un account` }
}

const app = OmegaForm.init({ trans: { from: Settings, texts: ({ language }) => texts[language] } })
const Signup = app.make("Signup", Fields)
// The bases that extend it keep it, with inputs or without.
const Later = app.extend({ classes: { label: "a" } }).extend({ inputs: { rating } }).make("Later", Fields)
const Together = OmegaForm.init({ inputs: { rating }, trans: { from: Settings, texts: () => undefined } })
  .make("Together", Fields)
// A later provider takes the place of the first.
const Swapped = app.extend({ trans: { from: Other, texts: () => undefined } }).make("Swapped", Fields)
const Keyed = OmegaForm.init({ trans: { from: Key, texts: (language) => texts[language] } }).make("Keyed", Fields)
const Free = OmegaForm.make("Free", Fields)

const SignupPage = Html.component({ name: "SignupPage", ...shell }).make({
  ...still,
  view: (h) => Signup.Form(h, { view: ({ root }) => root(h.form).children(Signup.Input(h, "name")) })
})
const LaterPage = Html.component({ name: "LaterPage", ...shell }).make({
  ...still,
  view: (h) =>
    Later.Form(h, { view: ({ root }) => root(h.form).children(Later.Input(h, "score", { kind: "rating" })) })
})
const TogetherPage = Html.component({ name: "TogetherPage", ...shell }).make({
  ...still,
  view: (h) =>
    Together.Form(h, { view: ({ root }) => root(h.form).children(Together.Input(h, "score", { kind: "rating" })) })
})
const SwappedPage = Html.component({ name: "SwappedPage", ...shell }).make({
  ...still,
  view: (h) => Swapped.Form(h, { view: ({ root }) => root(h.form).children(Swapped.Input(h, "name")) })
})
const KeyedPage = Html.component({ name: "KeyedPage", ...shell }).make({
  ...still,
  view: (h) => Keyed.Form(h, { view: ({ root }) => root(h.form).children(Keyed.Input(h, "name")) })
})
const FreePage = Html.component({ name: "FreePage", ...shell }).make({
  ...still,
  view: (h) => Free.Form(h, { view: ({ root }) => root(h.form).children(Free.Input(h, "name")) })
})

const shown = { language: "it", compact: true } as const
const All = Html.component({ name: "All", ...shell }).make({
  ...still,
  view: (h) => h.main(SignupPage(h, {}), LaterPage(h, {}), TogetherPage(h, {}), FreePage(h, {}))
})
// Given once, around the app.
const App = Component.provide(All, [{ provider: Settings, props: () => shown }])
const WrongProvider = Component.provide(SwappedPage, [{ provider: Settings, props: () => shown }])

declare const element: HTMLElement
declare const maybe: boolean
/** Compiles with `true` only when nothing is missing. */
const complete = <R>(_: Effect.Effect<unknown, unknown, R>, is: [R] extends [never] ? true : false) => is

export const cases = () => {
  complete(Effect.scoped(BrowserHost.mountEffect(App, {}, element)), true)
  complete(Effect.scoped(BrowserHost.mountEffect(FreePage, {}, element)), true)
  // @ts-expect-error nothing shares the language
  complete(Effect.scoped(BrowserHost.mountEffect(SignupPage, {}, element)), true)
  // @ts-expect-error also from a base that extends the one with `trans`
  complete(Effect.scoped(BrowserHost.mountEffect(LaterPage, {}, element)), true)
  // @ts-expect-error also with inputs in the same base
  complete(Effect.scoped(BrowserHost.mountEffect(TogetherPage, {}, element)), true)
  // @ts-expect-error also through a key
  complete(Effect.scoped(BrowserHost.mountEffect(KeyedPage, {}, element)), true)
  // @ts-expect-error the later provider is the one it needs
  complete(Effect.scoped(BrowserHost.mountEffect(WrongProvider, {}, element)), true)
  // @ts-expect-error also on the server
  complete(HtmlServer.renderToHtml(SignupPage, {}), true)

  OmegaForm.init({
    trans: {
      from: Settings,
      texts: (shared) => {
        const exact: { readonly language: Language; readonly compact: boolean } = shared
        // @ts-expect-error not among what it shares
        return texts[exact.language] ?? shared.locale
      }
    }
  })
  // @ts-expect-error it shares a number
  OmegaForm.init({ trans: { from: Other, texts: (language: Language) => texts[language] } })
  // @ts-expect-error messages by key, not a string
  OmegaForm.init({ trans: { from: Settings, texts: ({ language }) => language } })
  // @ts-expect-error a component that shares nothing
  OmegaForm.init({ trans: { from: Plain, texts: () => undefined } })
  // @ts-expect-error also a headless one
  OmegaForm.init({ trans: { from: Headless, texts: () => undefined } })
  // @ts-expect-error a key that asks which member to read
  OmegaForm.init({ trans: { from: Members, texts: () => undefined } })

  const stored = { from: Other, texts: (language: string) => ({ "general.fields.name": language }) }
  // @ts-expect-error it shares a number, also when kept in a variable
  OmegaForm.init({ trans: stored })
  // @ts-expect-error also in `extend`
  app.extend({ trans: stored })

  // @ts-expect-error one of the two asks which member to read
  OmegaForm.init({ trans: { from: maybe ? Key : Members, texts: () => undefined } })
  // @ts-expect-error a provider isn't messages: it would no longer be required
  const forwarded: OmegaForm.TransInput = stored

  const catalog = { from: "Da", "form.optional": "opzionale" }
  OmegaForm.init({ trans: catalog })
  OmegaForm.init({ trans: (key) => key === "form.optional" ? "opzionale" : undefined })

  // @ts-expect-error a key of ours is not for the errors of the server
  const refused = new OmegaForm.Rejected({ errors: [{ path: "name", message: "Taken", key: "validation.empty" }] })
  return { forwarded, refused }
}
