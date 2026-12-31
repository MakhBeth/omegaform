import { assert, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import * as Feedback from "../../src/Feedback.ts"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"
import * as Posted from "../../src/Posted.ts"
import { make } from "./forms.ts"

const Contact = Schema.Struct({ name: Schema.NonEmptyString, email: Schema.NonEmptyString })
const Bare = make("ContactForm", Contact)
const ContactForm = Bare.pipe(Form.withPosts)

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ from: Schema.declare((_): _ is Posted.Posted => true) }),
  model: Schema.Null,
  message: Schema.Unknown
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ContactForm(h, {
      props: { from: h.props.from },
      view: (form) =>
        form.root(h.form).children(Input.text(form, "name"), Input.text(form, "email"), Feedback.errors(form))
    })
})

const textbox = (name: string) => HtmlLocator.role("textbox", { name })

it("gives the value of a post that is right", () => {
  const posted = Posted.read(ContactForm, [["name", "Ada"], ["email", "ada@example.com"], ["other", "x"]])
  assert.deepStrictEqual(posted.ok && posted.value, { name: "Ada", email: "ada@example.com" })
})

it("says what the form needs before it takes a post", () => {
  assert.throws(() => Posted.read(Bare, []), /Form\.withPosts/)
})

layer(TestHost.layer(), { buildPerTest: true })("Posted", (it) => {
  it.effect("gives the state of a wrong one, and the form draws it again", () =>
    Effect.gen(function*() {
      const posted = Posted.read(ContactForm, [["name", "Ada"], ["email", ""]])
      if (posted.ok) return assert.fail("the e-mail is missing")
      const play = yield* HtmlPlay.make(Page, { from: posted.state })
      yield* play.expect(textbox("Name")).toHaveValue("Ada")
      yield* play.expect(textbox("Email")).toHaveAttribute("aria-invalid", "true")
      yield* play.expect(HtmlLocator.role("link", { name: "Email" })).toHaveCount(1)
    }))
})
