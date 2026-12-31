import { assert, layer } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { ControlAttributes } from "../../src/init.ts"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

/** Dates and times of the forms of `OmegaForm`. */
export const tests = ({ OmegaForm }: Subject) => {
  const form = OmegaForm.init()

  const Emitted = UiSchema.TaggedEnum({ Sent: { value: Schema.Unknown } })
  const page = { name: "Page", model: Schema.Null, message: Emitted, events: Emitted } as const

  type Born = string | null | undefined

  const pageOf = (
    born: Schema.Codec<unknown, Born>,
    { attrs = {}, form: made = form, hint = "", initial }: {
      readonly initial?: { readonly born: Born }
      readonly attrs?: ControlAttributes
      readonly hint?: string
      readonly form?: typeof form
    } = {}
  ) => {
    const BornForm = made.make("BornForm", Schema.Struct({ born }))
    return Html.component(page).make({
      init: () => null,
      update: ($, message) => $.emit(message),
      view: (h) =>
        BornForm.Form(h, {
          props: initial === undefined ? {} : { initial },
          onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
          view: ({ clear, reset, root, submit }) =>
            root(h.form).children(
              BornForm.Input(h, "born", { kind: "date", attrs, hint }),
              submit(h.button).children("Save"),
              reset(h.button).children("Reset"),
              clear(h.button).children("Clear")
            )
        })
    })
  }

  const button = (name: string) => HtmlLocator.role("button", { name })
  const [save, reset, clear] = [button("Save"), button("Reset"), button("Clear")] as const
  const names = ["day", "month", "year"] as const
  const part = (name: typeof names[number]) => Locator.attr("name", `born.${name}`)
  const group = Locator.attr("data-omega-form", "date")
  const sent = (born: unknown) => [Emitted.Sent({ value: { born } })]

  layer(TestHost.layer(), { buildPerTest: true })("the date input", (it) => {
    const mount = (...args: Parameters<typeof pageOf>) => HtmlPlay.make(pageOf(...args), {})
    type Play = Effect.Success<ReturnType<typeof mount>>

    const type = (play: Play, ...texts: ReadonlyArray<string>) =>
      Effect.forEach(texts, (text, index) => play.type(part(names[index]!), text), { discard: true })

    const expectShown = (play: Play, ...texts: ReadonlyArray<string>) =>
      Effect.forEach(texts, (text, index) => play.expect(part(names[index]!)).toHaveValue(text), { discard: true })

    const expectInvalid = (play: Play, invalid: ReadonlyArray<string>) =>
      Effect.forEach(
        names,
        (name) => play.expect(part(name)).toHaveAttribute("aria-invalid", invalid.includes(name) ? "true" : false),
        { discard: true }
      )

    it.effect("draws three named inputs in a group", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { hint: "From 1 January 2027" })
        yield* play.expect(HtmlLocator.role("group", { name: "Born" })).toExist()
        for (const name of ["Day", "Month", "Year"]) {
          yield* play.expect(HtmlLocator.role("textbox", { name })).toHaveAttributes({
            type: "text",
            inputmode: "numeric",
            name: `born.${name.toLowerCase()}`,
            id: /./,
            "aria-required": "true",
            "aria-invalid": false,
            "aria-describedby": false,
            placeholder: false
          })
        }
        yield* play.expect(group).toHaveAttribute("aria-describedby", /./)
        yield* play.expect(Locator.tag("fieldset")).toExist()
      }))

    it.effect("takes the names of the parts from trans", () =>
      Effect.gen(function*() {
        const italian = OmegaForm.init({
          trans: { "form.day": "Giorno", "form.month": "Mese", "form.year": "Anno" }
        })
        const play = yield* mount(Schema.DateFromString, { form: italian })
        for (const name of ["Giorno", "Mese", "Anno"]) yield* play.expect(HtmlLocator.role("textbox", { name })).toExist()
      }))

    it.effect("draws a DateFromString by itself", () =>
      Effect.gen(function*() {
        const Own = form.make("OwnForm", Schema.Struct({ born: Schema.DateFromString }))
        const Page = Html.component(page).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) => Own.Form(h, { view: ({ root }) => root(h.form).children(Own.Input(h, "born")) })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(part("year")).toExist()
      }))

    it.effect("submits the date typed", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString)
        yield* type(play, "05", "03", "2026")
        yield* play.click(save)
        yield* expectShown(play, "05", "03", "2026")
        assert.deepStrictEqual(play.root.emitted, sent(new Date("2026-03-05T00:00:00.000Z")))
      }))

    it.effect("keeps an unfinished date through a failed submit", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString)
        yield* type(play, "31", "2", "2026")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* expectShown(play, "31", "2", "2026")
        yield* play.expect(Locator.text("Enter a day from 1 to 28")).toExist()
        yield* expectInvalid(play, ["day"])
        yield* play.expect(part("day")).toHaveAttribute("aria-describedby", /./)
        yield* play.expect(part("month")).toHaveAttribute("aria-describedby", false)
      }))

    it.effect("asks for a required date left empty", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString)
        yield* play.click(save)
        yield* play.expect(Locator.text("Enter a value")).toExist()
        yield* expectInvalid(play, names)
        yield* play.expect(part("month")).toHaveAttribute("id", /-month$/)
        yield* play.expect(part("day")).toHaveAttribute("id", /control$/)
      }))

    it.effect("puts the id of the field on the first part to fix", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString)
        yield* type(play, "1", "1", "")
        yield* play.expect(part("day")).toHaveAttribute("id", /control$/)
        yield* play.click(save)
        yield* play.expect(part("year")).toHaveAttribute("id", /control$/)
        yield* play.expect(part("day")).toHaveAttribute("id", /-day$/)
      }))

    it.effect("follows the correction", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString)
        yield* type(play, "31", "2", "2026")
        yield* play.click(save)
        yield* play.type(part("day"), "28")
        yield* expectInvalid(play, [])
        yield* play.expect(Locator.text("Enter a day from 1 to 28")).toHaveCount(0)
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, sent(new Date("2026-02-28T00:00:00.000Z")))
      }))

    it.effect("marks the whole date for a limit", () =>
      Effect.gen(function*() {
        const later = Schema.DateFromString.check(Schema.isGreaterThanOrEqualToDate(new Date("2027-01-01")))
        const play = yield* mount(later)
        yield* type(play, "1", "1", "2020")
        yield* play.click(save)
        yield* play.expect(Locator.text("Enter 1 January 2027 or later")).toExist()
        yield* expectInvalid(play, names)
        yield* play.expect(part("day")).toHaveAttribute("id", /control$/)
      }))

    for (const [title, text] of [["no text", ""], ["only spaces", "  "]] as const) {
      it.effect(`empties with ${title}`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.NullOr(Schema.DateFromString), { initial: { born: "2024-01-05" } })
          yield* type(play, text, text, text)
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, sent(null))
        }))
    }

    it.effect("a reset takes the text away", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { initial: { born: "2024-01-05" } })
        yield* play.type(part("day"), "7")
        yield* expectShown(play, "7", "1", "2024")
        yield* play.click(reset)
        yield* expectShown(play, "5", "1", "2024")
        yield* play.type(part("month"), "")
        yield* expectShown(play, "5", "", "2024")
        yield* play.click(reset)
        yield* expectShown(play, "5", "1", "2024")
      }))

    for (const [name, press] of [["reset", reset], ["clear", clear]] as const) {
      it.effect(`a ${name} empties a date that started empty`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.DateFromString)
          yield* play.type(part("day"), "7")
          yield* play.click(press)
          yield* expectShown(play, "", "", "")
          yield* play.type(part("month"), "3")
          yield* expectShown(play, "", "3", "")
        }))
    }

    it.effect("shows the date of a date-time", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { initial: { born: "2024-01-01T10:30:00.000Z" } })
        yield* expectShown(play, "1", "1", "2024")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, sent(new Date("2024-01-01T10:30:00.000Z")))
        yield* play.type(part("day"), "2")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted.slice(1), sent(new Date("2024-01-02T00:00:00.000Z")))
      }))

    it.effect("shows a date that doesn't exist, and refuses it", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { initial: { born: "2024-02-31" } })
        yield* expectShown(play, "31", "2", "2024")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(Locator.text("Enter a day from 1 to 29")).toExist()
      }))

    it.effect("hides nothing it can't read", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { initial: { born: "nope" } })
        yield* expectShown(play, "nope", "", "")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
      }))

    it.effect("leaves to a plain string the text nobody edited", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String, { initial: { born: "nope" } })
        yield* expectShown(play, "nope", "", "")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, sent("nope"))
        yield* type(play, "5", "3", "2026")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted.slice(1), sent("2026-03-05"))
      }))

    it.effect("lets a pattern refuse it", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\d$/)), { initial: { born: "nope" } })
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* expectShown(play, "nope", "", "")
      }))

    it.effect("asks the browser for a birthday", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { attrs: { autocomplete: "bday" } })
        for (const name of names) yield* play.expect(part(name)).toHaveAttribute("autocomplete", `bday-${name}`)
        yield* play.expect(group).toHaveAttribute("autocomplete", false)
      }))

    it.effect("puts each attribute where it works", () =>
      Effect.gen(function*() {
        const attrs: ControlAttributes = {
          type: "date",
          placeholder: "dd",
          size: "4",
          list: "days",
          autocomplete: "on",
          inputmode: "text",
          enterkeyhint: "next",
          form: "other",
          tabindex: "2",
          autofocus: "",
          class: "wide",
          "data-x": "1"
        }
        const play = yield* mount(Schema.DateFromString, { attrs })
        const dropped = { type: "text", placeholder: false, size: false, list: false, autocomplete: false } as const
        const each = { inputmode: "text", enterkeyhint: "next", form: "other", tabindex: "2" }
        for (const name of names) {
          yield* play.expect(part(name)).toHaveAttributes({
            ...dropped,
            ...each,
            class: false,
            autofocus: name === "day" ? "" : false
          })
        }
        yield* play.expect(group).toHaveAttributes({
          class: "wide",
          "data-x": "1",
          type: false,
          placeholder: false,
          size: false,
          list: false,
          autocomplete: false,
          inputmode: false,
          tabindex: false,
          form: false,
          "aria-required": false,
          "aria-invalid": false
        })
      }))

    it.effect("can't be edited while readonly", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.DateFromString, { attrs: { readonly: "" }, initial: { born: "2024-01-05" } })
        for (const name of names) {
          yield* play.expect(part(name)).toHaveAttribute("readonly", "")
          yield* play.expect(part(name)).toBeDisabled(false)
        }
        yield* play.expect(group).toHaveAttribute("disabled", false)
      }))
  })

  const time = Locator.attr("name", "at")
  const understood = HtmlLocator.role("status")
  const sentAt = (at: unknown) => [Emitted.Sent({ value: { at } })]
  const expected = "Enter a time like 14:30"

  const timePageOf = (
    at: Schema.Codec<unknown, Born>,
    { attrs = {}, initial }: { readonly attrs?: ControlAttributes; readonly initial?: { readonly at: Born } } = {}
  ) => {
    const TimeForm = form.make("TimeForm", Schema.Struct({ at }))
    return Html.component(page).make({
      init: () => null,
      update: ($, message) => $.emit(message),
      view: (h) =>
        TimeForm.Form(h, {
          props: initial === undefined ? {} : { initial },
          onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
          view: ({ clear, reset, root, submit }) =>
            root(h.form).children(
              TimeForm.Input(h, "at", { kind: "time", attrs }),
              submit(h.button).children("Save"),
              reset(h.button).children("Reset"),
              clear(h.button).children("Clear")
            )
        })
    })
  }

  const HoursAndMinutes = Schema.String.check(Schema.isPattern(/^\d\d:\d\d$/))

  layer(TestHost.layer(), { buildPerTest: true })("the time input", (it) => {
    const mount = (...args: Parameters<typeof timePageOf>) => HtmlPlay.make(timePageOf(...args), {})

    it.effect("draws a text input with the whole keyboard", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String)
        yield* play.expect(time).toHaveAttributes({ type: "text", inputmode: false, placeholder: false })
        yield* play.expect(understood).toHaveText("")
        yield* play.expect(Locator.attr("data-omega-form", "time")).toHaveAttribute("role", "status")
      }))

    it.effect("submits the time typed and keeps the text", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String)
        yield* play.focus(time)
        yield* play.type(time, "2.30pm")
        yield* play.blur(time)
        yield* play.expect(time).toHaveValue("2.30pm")
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, sentAt("14:30"))
        yield* play.expect(time).toHaveValue("2.30pm")
      }))

    for (const [title, schema] of [["a string", Schema.String], ["a pattern", HoursAndMinutes]] as const) {
      it.effect(`keeps text that isn't a time through a failed submit, on ${title}`, () =>
        Effect.gen(function*() {
          const play = yield* mount(schema)
          yield* play.type(time, "25:00")
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, [])
          yield* play.expect(time).toHaveValue("25:00")
          yield* play.expect(time).toHaveAttribute("aria-invalid", "true")
          yield* play.expect(Locator.text(expected)).toExist()
        }))
    }

    for (const at of ["14:30:00", "25:00"]) {
      it.effect(`leaves an initial ${at} to the schema`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.String, { initial: { at } })
          yield* play.expect(time).toHaveValue(at)
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, sentAt(at))
        }))
    }

    it.effect("lets a pattern refuse an initial value", () =>
      Effect.gen(function*() {
        const play = yield* mount(HoursAndMinutes, { initial: { at: "25:0" } })
        yield* play.click(save)
        assert.deepStrictEqual(play.root.emitted, [])
        yield* play.expect(time).toHaveValue("25:0")
      }))

    for (const [title, text] of [["no text", ""], ["only spaces", "  "]] as const) {
      it.effect(`empties with ${title}`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.NullOr(Schema.String), { initial: { at: "14:30" } })
          yield* play.type(time, text)
          yield* play.click(save)
          assert.deepStrictEqual(play.root.emitted, sentAt(null))
        }))
    }

    it.effect("a reset takes the text away", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String, { initial: { at: "14:30" } })
        for (const text of ["2", "25:00"]) {
          yield* play.type(time, text)
          yield* play.click(reset)
          yield* play.expect(time).toHaveValue("14:30")
        }
      }))

    for (const [name, press] of [["reset", reset], ["clear", clear]] as const) {
      it.effect(`a ${name} empties a time that started empty`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.String)
          for (const text of ["2", "25:00"]) {
            yield* play.type(time, text)
            yield* play.click(press)
            yield* play.expect(time).toHaveValue("")
          }
        }))
    }

    it.effect("can't be edited while readonly", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String, { attrs: { readonly: "" } })
        yield* play.expect(time).toHaveAttribute("readonly", "")
        yield* play.expect(time).toBeDisabled(false)
      }))

    it.effect("says the time it understood on leaving the field", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String)
        yield* play.focus(time)
        yield* play.type(time, "2")
        yield* play.expect(understood).toHaveText("")
        yield* play.blur(time)
        yield* play.expect(time).toHaveValue("2")
        yield* play.expect(understood).toHaveText("02:00")
        yield* play.focus(time)
        yield* play.type(time, "21")
        yield* play.expect(understood).toHaveText("")
        yield* play.blur(time)
        yield* play.expect(understood).toHaveText("21:00")
        yield* play.click(reset)
        yield* play.expect(understood).toHaveText("")
      }))

    for (const text of ["14:30", "25:00", ""]) {
      it.effect(`has nothing to say about "${text}"`, () =>
        Effect.gen(function*() {
          const play = yield* mount(Schema.String, { initial: { at: "10:00" } })
          yield* play.focus(time)
          yield* play.type(time, text)
          yield* play.blur(time)
          yield* play.expect(understood).toHaveText("")
        }))
    }

    it.effect("has nothing to say about a value nobody typed", () =>
      Effect.gen(function*() {
        const play = yield* mount(Schema.String, { initial: { at: "14:30:00" } })
        yield* play.focus(time)
        yield* play.blur(time)
        yield* play.expect(understood).toHaveText("")
      }))
  })

  class SaveForever extends Command.Service<SaveForever>()("SaveForever", {
    success: Schema.Null,
    error: OmegaForm.Rejected
  }) {
    static readonly layer = this.toLayer(() => Effect.never)
  }

  layer(Layer.mergeAll(TestHost.layer(), SaveForever.layer), { buildPerTest: true })("dates and times while they save", (it) => {
    it.effect("can't be edited", () =>
      Effect.gen(function*() {
        const Saving = form.make("SavingForm", Schema.Struct({ born: Schema.DateFromString, at: Schema.String }), {
          save: () => SaveForever.make()
        })
        const Page = Html.component(page).make({
          init: () => null,
          update: ($, message) => $.emit(message),
          view: (h) =>
            Saving.Form(h, {
              props: { initial: { born: "2024-01-05" } },
              onEmit: { Submitted: ({ value }) => Emitted.Sent({ value }) },
              view: ({ root, submit }) =>
                root(h.form).children(
                  Saving.Input(h, "born"),
                  Saving.Input(h, "at", { kind: "time" }),
                  submit(h.button).children("Save")
                )
            })
        })
        const play = yield* HtmlPlay.make(Page, {})
        yield* play.expect(group).toBeDisabled(false)
        yield* play.click(save)
        yield* play.expect(group).toBeDisabled()
        yield* play.expect(time).toBeDisabled()
      }))
  })
}
