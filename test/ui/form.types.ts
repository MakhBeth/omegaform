// Compile-time checks, run by `pnpm check`. Nothing here executes.
import { type Effect, type Layer, Schema, type Scope } from "effect"
import { Command } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { type TestHost } from "effect/ui/testing"
import { OmegaForm } from "../../src/index.ts"

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const same = <A, B>(_: Equal<A, B>) => {}

const User = Schema.Struct({
  name: Schema.String,
  nick: Schema.String,
  age: Schema.Finite,
  country: Schema.Literals(["IT", "DE"]),
  birthday: Schema.DateFromString
})

class SaveUser extends Command.Service<SaveUser>()("SaveUser", {
  args: { user: Schema.toType(User) },
  success: Schema.Struct({ id: Schema.Number }),
  error: OmegaForm.Rejected
}) {}

class SaveElsewhere extends Command.Service<SaveElsewhere>()("SaveElsewhere", {
  args: { user: Schema.toType(User) },
  error: Schema.String
}) {}

const form = OmegaForm.init()
const Plain = form.make("PlainForm", User)
const Saving = form.make("SavingForm", User, { save: (user) => SaveUser.make({ user }) })

const page = { name: "Page", model: Schema.Null, message: Schema.Never } as const
const ignore = { Submitted: () => undefined as never }

declare const maybeSave: boolean
declare const texts: "name" | "nick"
declare const mixed: "name" | "country"

export const Page = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Plain.Form(h, {
        onEmit: {
          Submitted: ({ value }) => {
            same<typeof value, typeof User.Type>(true)
            return undefined
          }
        },
        view: (form) =>
          h.div(
            form.field("name").label,
            form.field(texts).label,
            // @ts-expect-error a number is not a text field
            form.field("age").label,
            // @ts-expect-error nor is a path that may be a select
            form.field(mixed).label
          )
      }),
      // @ts-expect-error the wrong type for a field
      Plain.Form(h, { props: { initial: { name: 3 } }, onEmit: ignore, view: () => h.div() })
    )
})

const SavingPage = Html.component(page).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Saving.Form(h, {
      onEmit: {
        Submitted: ({ value }) => {
          same<typeof value, { readonly id: number }>(true)
          return undefined
        }
      },
      view: () => h.div()
    })
})

type TestServices = Layer.Success<ReturnType<typeof TestHost.layer>> | Scope.Scope
declare const run: <A, E>(effect: Effect.Effect<A, E, TestServices>) => void
declare const runWithSave: <A, E>(effect: Effect.Effect<A, E, TestServices | SaveUser>) => void

export const cases = () => {
  runWithSave(HtmlPlay.make(SavingPage, {}))
  // The missing layer is the point: the Effect rule reports the same error as the compiler.
  /* oxlint-disable effecttsgo/missing-effect-context */
  // @ts-expect-error a form cannot mount without the layer of what saves it
  run(HtmlPlay.make(SavingPage, {}))
  /* oxlint-enable effecttsgo/missing-effect-context */
  // @ts-expect-error a form that may or may not save doesn't know what it submits
  form.make("MaybeForm", User, maybeSave ? { save: (user: typeof User.Type) => SaveUser.make({ user }) } : {})
  // @ts-expect-error the form can't show a failure that is not `Rejected`
  form.make("OtherForm", User, { save: (user) => SaveElsewhere.make({ user }) })

  // Typed message dictionary in `init`: known keys, parameterized callbacks, and field labels compile.
  OmegaForm.init({
    trans: {
      "form.includes_error": "There is a problem",
      "form.optional": "if you have one",
      "validation.string.minLength": ({ minLength }) => {
        same<typeof minLength, number>(true)
        return `Use at least ${minLength} characters`
      },
      "user.fields.name": "Your name"
    }
  })
  // @ts-expect-error unknown built-in message key (typo)
  OmegaForm.init({ trans: { "form.include_error": "Typo" } })
  // @ts-expect-error key without parameters does not take a function
  OmegaForm.init({ trans: { "form.optional": () => "optional" } })
}
