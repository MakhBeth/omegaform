import { inspect } from "node:util"
import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Logger, Redacted, Schema } from "effect"
import { Command } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { branch } from "../../src/form/branch.ts"
import { wholeDays } from "../../src/core/form/days.ts"
import { start, write } from "../../src/core/form/draft.ts"
import { date } from "../../src/form/date.ts"
import * as Form from "../../src/form/form.ts"
import * as Input from "../../src/form/input.ts"
import { withHydration } from "../../src/form/hydration.ts"
import { Leaving } from "../../src/form/leaving.ts"
import { make as textsOf } from "../../src/form/dictionary.ts"
import * as Messages from "../../src/form/messages.ts"
import { number } from "../../src/form/number.ts"
import * as Save from "../../src/form/save.ts"
import { withSecrets } from "../../src/form/secrets.ts"
import { select } from "../../src/form/select.ts"

const Contact = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  age: Schema.Finite,
  by: Schema.Union([
    Schema.Struct({ _tag: Schema.Literal("Email"), note: Schema.String, email: Schema.NonEmptyString }),
    Schema.Struct({ _tag: Schema.Literal("Phone"), note: Schema.String, phone: Schema.NonEmptyString })
  ])
})

const answer = (name: string) =>
  name === "Taken"
    ? Effect.fail({ errors: [{ path: "name", message: "This name is taken" }] })
    : Effect.succeed(name)

const saveIt = ({ name }: typeof Contact.Type) => Command.make("SaveIt", {}, () => answer(name) as never).make()

const ContactForm = Save.withSave(
  Messages.withMessages(Form.make("ContactForm", Contact), Messages.english),
  saveIt as never
)

const initial = { name: "Ada", age: 36, by: { _tag: "Email", note: "hi", email: "a@b.c" } } as const

const pageWith = (name: string) =>
  Html.component({ name: "Page", model: Schema.String, message: Schema.String }).make({
    init: () => "",
    update: (_, saved) => saved,
    view: (h, saved) =>
      h.main(
        ContactForm(h, {
          props: { initial: { ...initial, name } },
          onEmit: { Submitted: ({ value }) => typeof value === "string" ? value : "" },
          view: (form) =>
            form.root(h.form).children(
              Input.text(form, "name"),
              number(form, "age"),
              branch(form, "by"),
              form.submit(h.button).children("Send"),
              h.output.attr("data-values", "now").children(JSON.stringify(form.values))
            )
        }),
        h.p.attr("data-saved", "yes").children(saved)
      )
  })

const box = (name: string) => HtmlLocator.role("textbox", { name })
const send = HtmlLocator.role("button", { name: "Send" })
const saved = Locator.attr("data-saved", "yes")
const errorOf = (text: string) => Locator.text(text)

layer(TestHost.layer(), { buildPerTest: true })("a small form with a few modules on top", (it) => {
  it.effect("says what is wrong on submit, and stops when it is right", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith(""), {})
      yield* play.expect(box("Name")).toHaveAttribute("aria-invalid", false)
      yield* play.click(send)
      yield* play.expect(box("Name")).toHaveAttribute("aria-invalid", "true")
      yield* play.expect(errorOf("Enter at least 2 characters")).toHaveCount(1)
      yield* play.type(box("Name"), "Bob")
      yield* play.expect(box("Name")).toHaveAttribute("aria-invalid", false)
      yield* play.expect(errorOf("Enter at least 2 characters")).toHaveCount(0)
    }))

  it.effect("saves, and shows what the server refuses until that field changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith("Taken"), {})
      yield* play.click(send)
      yield* play.expect(errorOf("This name is taken")).toHaveCount(1)
      yield* play.expect(saved).toHaveText("")
      yield* play.type(box("Name"), "Free")
      yield* play.expect(errorOf("This name is taken")).toHaveCount(0)
      yield* play.click(send)
      yield* play.expect(saved).toHaveText("Free")
    }))

  it.effect("keeps half a number and refuses it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith("Ada"), {})
      yield* play.type(box("Age"), "-")
      yield* play.expect(box("Age")).toHaveValue("-")
      yield* play.click(send)
      yield* play.expect(errorOf("Enter a number")).toHaveCount(1)
      yield* play.expect(saved).toHaveText("")
    }))

  it.effect("starts another branch, and keeps what people wrote", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pageWith("Ada"), {})
      yield* play.change(HtmlLocator.role("combobox", { name: "By" }), "Phone")
      yield* play.expect(Locator.attr("data-values", "now")).toHaveText(
        JSON.stringify({ name: "Ada", age: 36, by: { _tag: "Phone", note: "hi", email: "a@b.c", phone: "" } })
      )
    }))
})

const drawn = (schema: Schema.Codec<any, any>, initial: Readonly<Record<string, unknown>>, path?: string) => {
  const Any = Messages.withMessages(Form.make("AnyForm", schema), Messages.english)
  const One = Html.component({ name: "One", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Any(h, {
        props: { initial },
        view: (form) =>
          form.root(h.form).children(path === undefined ? null : Input.text(form as never, path as never) as never)
      })
  })
  return Effect.map(HtmlServer.renderToHtml(One, {}), ({ failures }) => failures.length === 0 ? "" : inspect(failures, { depth: 9 }))
}

describe("a part of the schema the page has no module for", () => {
  const Day = Schema.Struct({ day: Schema.DateFromString })

  it.effect("stops a text input on a date, which would take 31 February for 2 March", () =>
    Effect.gen(function*() {
      const said = yield* drawn(Day, { day: "2024-02-29" }, "day")
      assert.include(said, `"day" needs its own input`)
    }))

  it.effect("knows a date behind a default too, and a day that doesn't exist", () =>
    Effect.gen(function*() {
      const first = Effect.succeed("2024-01-01")
      const day = Schema.NullOr(Schema.DateFromString).pipe(Schema.withDecodingDefaultKey(first))
      const Maybe = Schema.Struct({ day })
      assert.include(yield* drawn(Maybe, {}, "day"), `"day" needs its own input`)
      // The input for a date brings this to its form.
      const whole = (day: string) => wholeDays(Maybe.ast, start(Maybe.ast, { day }))
      // Half a date, which the schema refuses.
      const parts = { day: "31", month: "2", year: "2024" }
      assert.deepStrictEqual(whole("2024-02-31"), { day: { _tag: "PendingDate", parts } })
      assert.deepStrictEqual(whole("2024-1-5"), { day: "2024-01-05" })
    }))

  it.effect("stops a form without texts, whose errors would have no words", () =>
    Effect.gen(function*() {
      const Untold = Form.make("Untold", Day) as unknown as typeof ContactForm
      const Page = Html.component({ name: "One", model: Schema.Null, message: Schema.Unknown }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => Untold(h, { view: ({ root }) => root(h.form) })
      })
      const { failures } = yield* HtmlServer.renderToHtml(Page, {})
      assert.include(inspect(failures, { depth: 9 }), "Untold: it needs Form.withMessages")
    }))

  it.effect("stops a form in a Leaving that would lose what people changed without a question", () =>
    Effect.gen(function*() {
      const Page = Html.component({ name: "One", model: Schema.Null, message: Schema.Unknown }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => Leaving(h, { view: () => h.div(ContactForm(h, { view: ({ root }) => root(h.form) })) })
      })
      const { failures } = yield* HtmlServer.renderToHtml(Page, {})
      assert.include(inspect(failures, { depth: 9 }), "ContactForm: it needs Leaving.withQuestion")
    }))

  it.effect("stops an input on a secret, of either kind", () =>
    Effect.gen(function*() {
      const password = Schema.RedactedFromValue(Schema.String)
      const Account = Schema.Struct({ account: Schema.Struct({ password }), pin: Schema.Redacted(Schema.String) })
      const initial = { account: { password: "a" }, pin: Redacted.make("b") }
      assert.include(yield* drawn(Account, initial, "account.password"), `"account.password" needs Form.withSecrets`)
      assert.include(yield* drawn(Account, initial, "pin"), `"pin" needs Form.withSecrets`)
    }))

  it.effect("leaves what nobody draws to the schema", () =>
    Effect.gen(function*() {
      assert.strictEqual(yield* drawn(Day, { day: "2024-02-29" }), "")
    }))
})

const Login = Schema.Struct({
  password: Schema.Redacted(Schema.String.check(Schema.isMinLength(4)), { label: "password" }),
  pin: Schema.RedactedFromValue(Schema.Int)
})
const LoginForm = withSecrets(Messages.withMessages(
  Form.make("LoginForm", Login),
  textsOf({
    "validation.string.minLength": ({ minLength }) => `At least ${minLength}`,
    "validation.integer.expected": ({ actualValue }) => `Not whole: ${actualValue}`
  })
))

layer(TestHost.layer(), { buildPerTest: true })("a form with secrets", (it) => {
  it.effect("edits the text, never says it, and gives a Redacted", () =>
    Effect.gen(function*() {
      const sent: Array<unknown> = []
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown }).make({
        init: () => null,
        update: ($, value) => {
          sent.push(value)
          return $.model
        },
        view: (h) =>
          LoginForm(h, {
            props: { initial: { password: Redacted.make("abc", { label: "password" }), pin: 1 } },
            onEmit: { Submitted: ({ value }) => value },
            view: (form) =>
              form.root(h.form).children(
                Input.password(form, "password"),
                number(form, "pin"),
                form.submit(h.button).children("Send")
              )
          })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const password = Locator.attr("name", "password")
      yield* play.expect(password).toHaveAttribute("type", "password")
      yield* play.expect(password).toHaveValue("abc")
      yield* play.type(box("Pin"), "12.5")
      yield* play.click(send)
      yield* play.expect(errorOf("At least 4")).toHaveCount(1)
      yield* play.expect(errorOf("Not whole: <redacted>")).toHaveCount(1)
      yield* play.type(password, "hunter2")
      yield* play.type(box("Pin"), "12")
      yield* play.click(send)
      assert.deepStrictEqual(sent, [{ password: Redacted.make("hunter2", { label: "password" }), pin: Redacted.make(12) }])
    }))
})

describe("a form that the server draws", () => {
  const Any = Schema.Struct({ name: Schema.String, nick: Schema.UndefinedOr(Schema.String) })
  const sent = (nick: string | undefined, hydrated: boolean) => {
    const base = Messages.withMessages(Form.make("SentForm", Any), Messages.english)
    const Sent = hydrated ? withHydration(base) : base
    const Page = Html.component({ name: "SentPage", model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => Sent(h, { props: { initial: { name: "Ada", nick } }, view: (form) => form.root(h.form) })
    })
    const said: Array<unknown> = []
    // Effect warns about a state it can't send, and the browser then draws the form from the start.
    const logger = Logger.make(({ message }) => void said.push(message))
    return HtmlServer.renderToHtml(Page, {}).pipe(
      Effect.map(({ state }) => ({ said: inspect(said), state: JSON.stringify(state) })),
      Effect.provide(Logger.layer([logger]))
    )
  }

  it.effect("sends texts as they are", () =>
    Effect.gen(function*() {
      const { said, state } = yield* sent("Countess", false)
      assert.strictEqual(said, "[]")
      assert.include(state, `"nick":"Countess"`)
    }))

  it.effect("says which module sends a value that JSON doesn't have", () =>
    Effect.gen(function*() {
      const { said, state } = yield* sent(undefined, false)
      assert.include(said, "needs Form.withHydration")
      assert.notInclude(state, "Ada")
      const whole = yield* sent(undefined, true)
      assert.strictEqual(whole.said, "[]")
      assert.include(whole.state, "Ada")
    }))
})

describe("what an input brings to its form", () => {
  const note = Schema.String
  const Told = Schema.Struct({
    by: Schema.Union([
      Schema.Struct({ _tag: Schema.Literal("Email"), note }),
      Schema.Struct({ _tag: Schema.Literal("Phone"), note: Schema.NullOr(note) })
    ]),
    day: Schema.DateFromString
  })
  const pageOf = (draw: (form: never) => ReadonlyArray<never>) => {
    const Any = Messages.withMessages(Form.make("AnyForm", Told), Messages.english)
    const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        Any(h, {
          props: { initial: { by: { note: "hi" }, day: "2023-02-31" } },
          view: (form) =>
            form.root(h.form).children(...draw(form as never), form.submit(h.button).children("Send"))
        })
    })
    return Page
  }
  const playing = (draw: (form: never) => ReadonlyArray<never>) => HtmlPlay.make(pageOf(draw), {})

  layer(TestHost.layer(), { buildPerTest: true })((it) => {
    it.effect("a date brings the days that exist", () =>
      Effect.gen(function*() {
        const play = yield* playing((form) => [date(form, "day" as never) as never])
        yield* play.click(send)
        yield* play.expect(errorOf("Enter a day from 1 to 28")).toHaveCount(1)
      }))

    it.effect("the choice of a branch brings how each branch says empty", () =>
      Effect.gen(function*() {
        const play = yield* playing((form) => [
          branch(form, "by"),
          Input.text(form, "by.note" as never) as never
        ])
        yield* play.type(box("Note (optional)"), "")
        yield* play.expect(box("Note (optional)")).toHaveValue("")
        yield* play.expect(send).toHaveCount(1)
      }))
  })

  it.effect("another input at the choice of a branch names the one to use", () =>
    Effect.gen(function*() {
      const { failures } = yield* HtmlServer.renderToHtml(pageOf((form) => [select(form, "by._tag" as never) as never]), {})
      assert.include(inspect(failures, { depth: 9 }), "\"by._tag\" is the choice of a union. Use Input.branch")
    }))

  it("and without that choice an emptied field names what to add", () => {
    assert.throws(() => write(Told.ast, { by: { note: "hi" } }, "by.note", undefined), /"by.note" needs Form.withUnions/)
  })
})
