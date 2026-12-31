import { layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import * as AutoGen from "../../src/AutoGen.ts"
import * as Feedback from "../../src/Feedback.ts"
import * as Field from "../../src/Field.ts"
import * as Form from "../../src/Form.ts"
import * as Input from "../../src/Input.ts"
import * as Messages from "../../src/Messages.ts"
import { OmegaForm } from "../../src/index.ts"
import { make } from "./forms.ts"

/** What a form is given besides its schema: ids, texts, and a place on the page. */

const Contact = Schema.Struct({
  name: Schema.NonEmptyString,
  news: Schema.Boolean,
  tier: Schema.Literals(["Low", "High"])
})
const still = { model: Schema.Null, message: Schema.Unknown } as const
const pageOf = <R>(view: (h: Html.H<unknown>) => View.Content<unknown, R>) =>
  Html.component({ ...still, name: "Page" }).make({ init: () => null, update: ($) => $.model, view })

const role = (role: "textbox" | "button" | "link" | "group") => (name: string) => HtmlLocator.role(role, { name })
const [textbox, button] = [role("textbox"), role("button")] as const

const idOf = (path: string) => `contact-${path}`

layer(TestHost.layer(), { buildPerTest: true })("withIds", (it) => {
  const forms = {
    "before the texts and posts": Form.make("ContactForm", Contact).pipe(
      Form.withIds(idOf),
      Form.withMessages(Messages.english),
      Form.withPosts
    ),
    "after a wrapper": make("ContactForm", Contact).pipe(
      Form.withWrapper((h, field, control) =>
        h.div(h.label.attrs({ id: field.labelId, for: field.id }).children(field.label), control)
      ),
      Form.withIds(() => "replaced"),
      Form.withIds(idOf)
    )
  }
  for (const [name, ContactForm] of Object.entries(forms)) {
    it.effect(`gives the controls ids of your own, given ${name}`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(
          pageOf((h) =>
            ContactForm(h, {
              view: (form) =>
                form.root(h.form).children(
                  Feedback.errors(form),
                  Input.text(form, "name", { hint: "As on a letter" }),
                  Input.checkbox(form, "news"),
                  h.output(Field.make(form, "name").id),
                  form.submit(h.button).children("Save")
                )
            })
          ),
          {}
        )
        yield* play.click(button("Save"))
        yield* play.expect(textbox("Name")).toHaveAttribute("id", "contact-name")
        yield* play.expect(textbox("Name")).toHaveAttribute(
          "aria-describedby",
          "contact-name-hint contact-name-error"
        )
        yield* play.expect(HtmlLocator.role("checkbox")).toHaveAttribute("id", "contact-news")
        yield* play.expect(HtmlLocator.role("status")).toHaveText("contact-name")
        yield* play.expect(role("link")("Name")).toHaveAttribute("href", "#contact-name")
      }))
  }
})

const italian = Messages.make({ "general.fields.name": "Nome", "signup.fields.name": "Nome utente" })
const german = Messages.make({ "general.fields.name": "Name (de)" })

const Switched = UiSchema.TaggedEnum({ Switched: { code: Schema.String } })

/** What an app has for the language people chose. */
const Language = Html.component({
  name: "Language",
  model: Schema.Struct({ code: Schema.String }),
  message: Switched,
  shares: { value: ({ model }) => model }
}).make({
  init: () => ({ code: "it" }),
  update: { Switched: ($, { code }) => $.evolve({ code }) },
  parts: (p) => ({ german: p.part("button", (b) => b.on("click", Switched.Switched({ code: "de" }))) })
})

const languages = Messages.fromShared(Language, ({ code }) => code === "it" ? italian : german)

layer(TestHost.layer(), { buildPerTest: true })("messages", (it) => {
  const drawn = <R>(input: (h: Html.H<unknown>) => View.Content<unknown, R>) =>
    pageOf((h) => Language(h, { view: ({ german }) => h.div(german(h.button).children("Deutsch"), input(h)) }))

  it.effect("nested look for the labels under a name first", () =>
    Effect.gen(function*() {
      const messages = Messages.orElse(italian, Messages.english)
      const Signup = Form.make("Signup", Contact).pipe(Form.withMessages(Messages.nested(messages, "signup")))
      const Other = Form.make("Other", Contact).pipe(Form.withMessages(messages.pipe(Messages.nested("other"))))
      const play = yield* HtmlPlay.make(
        pageOf((h) =>
          h.div(
            Signup(h, { view: (form) => form.root(h.form).children(Input.text(form, "name")) }),
            Other(h, { view: (form) => form.root(h.form).children(Input.text(form, "name")) })
          )
        ),
        {}
      )
      yield* play.expect(textbox("Nome utente")).toHaveCount(1)
      yield* play.expect(textbox("Nome")).toHaveCount(1)
    }))

  it.effect("fromShared follow what a provider shares, and keep what people typed", () =>
    Effect.gen(function*() {
      const Signup = Form.make("Signup", Contact).pipe(
        Form.withMessages(languages.pipe(Messages.orElse(Messages.english), Messages.nested("signup")))
      )
      const play = yield* HtmlPlay.make(
        drawn((h) =>
          Signup(h, {
            view: (form) =>
              form.root(h.form).children(Input.text(form, "name"), form.submit(h.button).children("Save"))
          })
        ),
        {}
      )
      yield* play.click(button("Save"))
      yield* play.expect(textbox("Nome utente")).toHaveAttribute("aria-invalid", "true")
      yield* play.type(textbox("Nome utente"), "Ada")
      yield* play.click(button("Deutsch"))
      yield* play.expect(textbox("Name (de)")).toHaveValue("Ada")
    }))

  it.effect("given later take the place of those from a provider", () =>
    Effect.gen(function*() {
      const Signup = Form.make("Signup", Contact).pipe(
        Form.withMessages(languages),
        Form.withMessages(Messages.english)
      )
      const play = yield* HtmlPlay.make(
        drawn((h) => Signup(h, { view: (form) => form.root(h.form).children(Input.text(form, "name")) })),
        {}
      )
      yield* play.expect(textbox("Name")).toHaveCount(1)
    }))
})

// Both have a `name`, so nothing but the form tells whose it is.
const Outer = make("Outer", Contact)
const Inner = make("Inner", Contact)
const omega = OmegaForm.init()
const OuterOmega = omega.make("Outer", Contact)
const InnerOmega = omega.make("Inner", Contact)

layer(TestHost.layer(), { buildPerTest: true })("a form inside another form", (it) => {
  type OuterView = Form.View<"Outer", typeof Contact.Type, typeof Contact.Encoded>
  const inside = <R>(draw: (h: Html.H<unknown>, outer: OuterView) => View.Content<unknown, R>) =>
    pageOf((h) =>
      Outer(h, {
        view: (outer) =>
          h.div(
            Inner(h, { view: (inner) => inner.root(h.form).children(draw(h, outer)) }),
            h.output(outer.values.name)
          )
      })
    )
  const drawn = {
    "an input": inside((_, outer) => Input.text(outer, "name")),
    "an input bound at the top": inside(() => Input.text(Outer)("name")),
    "an input that got its path first": inside((_, outer) => Input.text("name")(outer)),
    "AutoGen.fields": inside((_, outer) => AutoGen.fields(outer, { pick: ["name"] })),
    "AutoGen.withInputs": inside((_, outer) => AutoGen.withInputs({ text: Input.text }).input(outer, "name")),
    "an input of OmegaForm": pageOf((h) =>
      OuterOmega.Form(h, {
        view: (outer) =>
          h.div(
            InnerOmega.Form(h, { view: ({ root }) => root(h.form).children(OuterOmega.Input(h, "name")) }),
            h.output(outer.values.name)
          )
      })
    )
  }

  for (const [name, Page] of Object.entries(drawn)) {
    it.effect(`takes ${name} of the outer one`, () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.type(textbox("Name"), "Ada")
        yield* play.expect(textbox("Name")).toHaveValue("Ada")
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Ada")
      }))
  }

  it.effect("takes a summary of the outer one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        inside((h, outer) => h.div(Feedback.errors(outer), Input.text(outer, "name", { validateOnBlur: true }))),
        {}
      )
      yield* play.focus(textbox("Name"))
      yield* play.type(textbox("Name"), "Ada")
      yield* play.type(textbox("Name"), "")
      yield* play.blur(textbox("Name"))
      yield* play.expect(HtmlLocator.role("link", { name: "Name" })).toHaveCount(1)
    }))

  it.effect("keeps its own values", () =>
    Effect.gen(function*() {
      const Page = pageOf((h) =>
        Outer(h, {
          view: (outer) =>
            h.div(
              h.fieldset.attr("aria-label", "Outer").children(Input.text(outer, "name")),
              Inner(h, {
                view: (inner) =>
                  inner.root(h.form).children(h.fieldset.attr("aria-label", "Inner").children(Input.text(inner, "name")))
              })
            )
        })
      )
      const play = yield* HtmlPlay.make(Page, {})
      const [outer, inner] = [role("group")("Outer"), role("group")("Inner")] as const
      yield* play.type(Locator.inside(inner, textbox("Name")), "Ada")
      yield* play.expect(Locator.inside(inner, textbox("Name"))).toHaveValue("Ada")
      yield* play.expect(Locator.inside(outer, textbox("Name"))).toHaveValue("")
    }))
})

const Named = UiSchema.TaggedEnum({ Named: { name: Schema.String } })
const WrittenForm = make("ContactForm", Contact)
const Suggest = Html.component({ name: "Suggest", model: Schema.Null, message: Named }).make({
  init: () => null,
  update: ($, { name }) => $.send(WrittenForm, Form.write(WrittenForm, "name", name)),
  view: (h) => h.button.on("click", Named.Named({ name: "Ada" })).children("Suggest")
})

layer(TestHost.layer(), { buildPerTest: true })("write", (it) => {
  it.effect("fills in a field from another component", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        pageOf((h) =>
          WrittenForm(h, { view: ({ root }) => root(h.form).children(Input.text(WrittenForm, "name"), Suggest(h, {})) })
        ),
        {}
      )
      yield* play.click(button("Suggest"))
      yield* play.expect(textbox("Name")).toHaveValue("Ada")
    }))
})
