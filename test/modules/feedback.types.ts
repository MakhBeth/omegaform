// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import * as Feedback from "../../src/Feedback.ts"
import { make } from "./forms.ts"

const NameForm = make("NameForm", Schema.Struct({ name: Schema.String }))
const OtherForm = make("OtherForm", Schema.Struct({ name: Schema.String }))

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown })

export const Inside = Page.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NameForm(h, {
      view: (form) =>
        form.root(h.form).children(
          Feedback.errors(form),
          Feedback.errors(NameForm, { view: (h, { title }) => h.p(title) }),
          Feedback.status(form)
        )
    })
})

export const OfAnother = Page.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => NameForm(h, { view: (form) => form.root(h.form).children(Feedback.errors(OtherForm)) })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void

export const mounted = () => {
  run(HtmlPlay.make(Inside, {}))
  // The missing form is the point here: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error the errors of a form that isn't around them
  run(HtmlPlay.make(OfAnother, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
}

// @ts-expect-error it takes the form
export const alone = () => Feedback.status()
