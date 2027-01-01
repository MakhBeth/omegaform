import { assert, layer } from "@effect/vitest"
import { Effect, Match, Schema } from "effect"
import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import * as Form from "../../src/Form.ts"
import * as Field from "../../src/form/field.ts"
import { OmegaForm } from "../../src/index.ts"
import * as Messages from "../../src/Messages.ts"

const form = OmegaForm.init()
const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })

type Draw = (h: Html.H<typeof Emitted.Type>) => View.Content<typeof Emitted.Type>

const pageOf = (draw: Draw) =>
  Html.component({ name: "Page", model: Schema.Null, message: Emitted, events: Emitted }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: draw
  })

const sent = ({ value }: { readonly value: unknown }) => Emitted.Sent({ value })

const textbox = (name: string) => HtmlLocator.role("textbox", { name })
const radio = (name: string) => HtmlLocator.role("radio", { name })
const button = (name: string) => HtmlLocator.role("button", { name })
const [save, summary, output] = [button("Save"), HtmlLocator.role("alert"), HtmlLocator.role("status")] as const

const Text = Schema.String.check(Schema.isMinLength(2))
const AorB = Schema.Union([
  Schema.Struct({ _tag: Schema.Literal("A"), a: Text, common: Text }),
  Schema.Struct({ _tag: Schema.Literal("B"), b: Schema.Finite })
])

const Root = form.make("RootForm", AorB)
const RootPage = pageOf((h) =>
  Root.Form(h, {
    props: { initial: { _tag: "A" } },
    onEmit: { Submitted: sent },
    view: ({ root, submit, tag }) =>
      root(h.form).children(
        Root.Input(h, "_tag"),
        Match.value(tag()).pipe(
          Match.tag("A", () => [Root.Input(h, "a"), Root.Input(h, "common")]),
          Match.tag("B", () => Root.Input(h, "b")),
          Match.when(null, () => null),
          Match.exhaustive
        ),
        submit(h.button).children("Save")
      )
  })
)

const Nested = form.make("NestedForm", Schema.Struct({ union: Schema.NullOr(AorB) }))
const NestedPage = pageOf((h) =>
  Nested.Form(h, {
    onEmit: { Submitted: sent },
    view: ({ root, tag, values }) =>
      root(h.form).children(
        Nested.Input(h, "union._tag", { label: "Union" }),
        Match.value(tag("union")).pipe(
          Match.tag("A", () => Nested.Input(h, "union.a")),
          Match.tag("B", () => Nested.Input(h, "union.b")),
          Match.when(null, () => null),
          Match.exhaustive
        ),
        h.output(JSON.stringify(values.union))
      )
  })
)

const Either = form.make(
  "EitherForm",
  Schema.Union([
    Schema.Struct({ first: Schema.Literal("alpha"), alpha: Text }),
    Schema.Struct({ first: Schema.Literal("beta"), beta: Text })
  ])
)
const EitherPage = pageOf((h) =>
  Either.Form(h, {
    props: { initial: { first: "alpha" } },
    onEmit: { Submitted: sent },
    view: ({ root, submit, values }) =>
      root(h.form).children(
        Either.Input(h, "first"),
        values.first === "alpha" ? Either.Input(h, "alpha", { label: "One" }) : null,
        values.first === "beta" ? Either.Input(h, "beta", { label: "Two" }) : null,
        Either.Errors(h),
        submit(h.button).children("Save")
      )
  })
)

const Contacts = form.make(
  "ContactsForm",
  Schema.Struct({
    who: Schema.Union([
      Schema.TaggedStruct("Person", { email: Schema.NonEmptyString, contact: Schema.NonEmptyString }),
      Schema.TaggedStruct("Company", {
        email: Schema.NonEmptyString,
        contact: Schema.Struct({ name: Schema.NonEmptyString, phone: Schema.NonEmptyString })
      })
    ])
  })
)
const ContactsPage = pageOf((h) =>
  Contacts.Form(h, {
    onEmit: { Submitted: sent },
    view: ({ root, tag }) =>
      root(h.form).children(
        Contacts.Input(h, "who._tag"),
        Contacts.Input(h, "who.email"),
        Match.value(tag("who")).pipe(
          Match.tag("Person", () => Contacts.Input(h, "who.contact")),
          Match.tag("Company", () => [Contacts.Input(h, "who.contact.name"), Contacts.Input(h, "who.contact.phone")]),
          Match.when(null, () => null),
          Match.exhaustive
        )
      )
  })
)

layer(TestHost.layer(), { buildPerTest: true })("a union", (it) => {
  it.effect("at the root draws the branch chosen, and submits it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(RootPage, {})
      yield* play.expect(textbox("A")).toExist()
      yield* play.expect(textbox("B")).toBeAbsent()
      yield* play.type(textbox("A"), "aaaa")
      yield* play.type(textbox("Common"), "hello")
      yield* play.click(save)
      yield* play.click(radio("B"))
      yield* play.expect(textbox("B")).toExist()
      yield* play.expect(textbox("A")).toBeAbsent()
      yield* play.type(textbox("B"), "42")
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [
        Emitted.Sent({ value: { _tag: "A", a: "aaaa", common: "hello" } }),
        Emitted.Sent({ value: { _tag: "B", b: 42 } })
      ])
    }))

  it.effect("has no tag without a branch, or on one the schema doesn't know", () =>
    Effect.gen(function*() {
      const Pets = Schema.Struct({ none: Schema.NullOr(AorB), empty: AorB, wrong: AorB, right: AorB })
      const PetsForm = form.make("PetsForm", Pets)
      const Small = Form.make("SmallForm", Pets).pipe(Form.withMessages(Messages.english))
      // SAFETY: the test starts from values the schema refuses.
      const initial = { none: null, empty: {}, wrong: { _tag: "C" as "A" }, right: { _tag: "B" } } as const
      const expected = JSON.stringify([null, null, null, { _tag: "B" }])
      const Big = pageOf((h) =>
        PetsForm.Form(h, {
          props: { initial },
          view: ({ root, tag }) =>
            root(h.form).children(h.output(JSON.stringify([tag("none"), tag("empty"), tag("wrong"), tag("right")])))
        })
      )
      const Bare = pageOf((h) =>
        Small(h, {
          props: { initial },
          view: (view) =>
            view.root(h.form).children(h.output(JSON.stringify([
              Field.tag(view, "none"),
              Field.tag(view, "empty"),
              Field.tag(view, "wrong"),
              Field.tag(view, "right")
            ])))
        })
      )
      yield* (yield* HtmlPlay.make(Big, {})).expect(output).toHaveText(expected)
      yield* (yield* HtmlPlay.make(Bare, {})).expect(output).toHaveText(expected)
    }))

  it.effect("that can be null draws no branch before a choice, nor after ×", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NestedPage, {})
      yield* play.expect(textbox("A")).toBeAbsent()
      yield* play.expect(textbox("B")).toBeAbsent()
      yield* play.click(radio("A"))
      yield* play.expect(textbox("A")).toExist()
      yield* play.click(radio("B"))
      yield* play.expect(textbox("A")).toBeAbsent()
      yield* play.expect(textbox("B")).toExist()
      yield* play.click(button("Clear Union"))
      yield* play.expect(output).toHaveText("null")
      yield* play.expect(textbox("B")).toBeAbsent()
    }))

  it.effect("told apart by another field is read from the values", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(EitherPage, {})
      yield* play.expect(textbox("Two")).toBeAbsent()
      yield* play.click(save)
      yield* play.expect(summary).toHaveText(/One/)
      yield* play.click(radio("beta"))
      yield* play.expect(textbox("One")).toBeAbsent()
      yield* play.expect(summary).toHaveText("")
      yield* play.type(textbox("Two"), "here we go")
      yield* play.click(save)
      assert.deepStrictEqual(play.root.emitted, [Emitted.Sent({ value: { first: "beta", beta: "here we go" } })])
    }))

  it.effect("empties a field whose type changes with the branch, and keeps the others", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ContactsPage, {})
      yield* play.type(textbox("Email"), "ada@x.it")
      yield* play.type(textbox("Contact"), "Ada")
      yield* play.click(radio("Company"))
      yield* play.expect(textbox("Name")).toHaveValue("")
      yield* play.expect(textbox("Phone")).toHaveValue("")
      yield* play.expect(textbox("Email")).toHaveValue("ada@x.it")
    }))
})
