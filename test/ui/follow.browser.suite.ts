import { Deferred, Effect, Exit, Schema, Scope } from "effect"
import { Command, UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
}

export const tests = ({ OmegaForm }: Subject) => {
  const Team = Schema.Struct({
    name: Schema.NonEmptyString,
    revision: Schema.Finite,
    people: Schema.Array(Schema.Struct({ email: Schema.NonEmptyString }))
  })
  const TeamForm = OmegaForm.init().make("TeamForm", Team, { followInitial: true })

  const TeamPage = Html.component({
    name: "TeamPage",
    props: Schema.Struct({ name: Schema.String, revision: Schema.Finite }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      TeamForm.Form(h, {
        props: { initial: { ...h.props, people: [{ email: "ada@example.com" }] } },
        view: ({ array, root }) =>
          root(h.form).children(
            TeamForm.Input(h, "name"),
            array("people").rows.map((row) => row.root(h.div).children(TeamForm.Input(h, `${row.path}.email`)))
          )
      })
  })

  it("a new initial leaves the focus where it is, also in a row", async () => {
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    const mount = BrowserHost.mountEffect(TeamPage, { name: "one", revision: 1 }, container)
    const root = Effect.runSync(Scope.provide(mount, scope))
    const name = page.getByRole("textbox", { name: "Name" })
    const email = page.getByRole("textbox", { name: "Email" })
    await email.click()
    root.setProps({ name: "two", revision: 2 })
    await expect.element(name).toHaveValue("two")
    await expect.element(email).toHaveFocus()
    await name.click()
    root.setProps({ name: "three", revision: 3 })
    await expect.element(name).toHaveValue("three")
    await expect.element(name).toHaveFocus()
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  })

  const Price = Schema.Struct({ amount: Schema.NonEmptyString })

  class SavePrice extends Command.Service<SavePrice>()("SavePrice", {
    success: Price,
    error: OmegaForm.Rejected
  }) {
    static readonly layer = this.toLayer(() => Effect.succeed({ amount: "19.95" }).pipe(Effect.delay("50 millis")))
  }

  const PriceForm = OmegaForm.init().make("PriceForm", Price, {
    save: () => SavePrice.make(),
    followInitial: (price) => price
  })

  const PricePage = Html.component({ name: "PricePage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      PriceForm.Form(h, {
        props: { initial: { amount: "19.95" } },
        view: ({ root, submit }) =>
          root(h.form).children(PriceForm.Input(h, "amount"), submit(h.button).children("Save"))
      })
  })

  it("the answer of a save leaves the focus on the button", async () => {
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    const mount = BrowserHost.mountEffect(PricePage, {}, container)
    Effect.runSync(Scope.provide(Effect.provide(mount, SavePrice.layer), scope))
    const amount = page.getByRole("textbox", { name: "Amount" })
    await amount.fill("19.9500")
    await userEvent.keyboard("{Enter}")
    await expect.element(amount).toHaveValue("19.95")
    await expect.element(page.getByRole("button", { name: "Save" })).toHaveFocus()
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  })

  const Stock = Schema.Struct({ count: Schema.NonEmptyString, weight: Schema.Finite, revision: Schema.Finite })
  type Stock = typeof Stock.Type

  let sent: Array<number> = []
  let answer = Deferred.makeUnsafe<Stock, OmegaForm.Rejected>()

  class SaveStock extends Command.Service<SaveStock>()("SaveStock", {
    args: { stock: Stock },
    success: Stock,
    error: OmegaForm.Rejected
  }) {
    static readonly layer = this.toLayer(({ stock }) =>
      Effect.suspend(() => {
        sent.push(stock.revision)
        return Deferred.await(answer)
      })
    )
  }

  /** Keeps the text as it was typed while it says the same number, as the input of an app may do. */
  const Spelled = Html.component({
    name: "Spelled",
    props: Schema.Struct({
      value: Schema.String,
      start: Schema.Finite,
      attrs: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String))
    }),
    model: Schema.Struct({ text: Schema.UndefinedOr(Schema.String) }),
    message: UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Restarted: {} }),
    events: UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
  }).make({
    onPropsChange: ({ start }, previous) => start === previous.start ? undefined : { _tag: "Restarted" },
    init: () => ({ text: undefined }),
    update: {
      Typed: ($, { text }) => $.evolve({ text }).emit({ _tag: "Changed", value: String(Number(text)) }),
      Restarted: ($) => $.evolve({ text: undefined })
    },
    view: (h, { text }) =>
      h.input.attrs({ ...h.props.attrs, "data-start": String(h.props.start) })
        .value(text ?? h.props.value)
        .on("input", ({ value }) => ({ _tag: "Typed", text: value }))
  })
  const spelled = OmegaForm.renderer<string>((h, f) =>
    f.wrap(
      Spelled(h, {
        props: { value: f.value ?? "", start: f.start, attrs: f.attrs },
        onEmit: { Changed: ({ value }) => f.change(value) }
      })
    )
  )

  const starting = OmegaForm.renderer<string>((h, f) =>
    f.wrap(f.control(h.input.attr("data-start", String(f.start))).value(f.value ?? "")
      .on("input", ({ value }) => f.change(value)))
  )
  const StockForm = OmegaForm.init({ inputs: { spelled, starting } }).make("StockForm", Stock, {
    save: (stock) => SaveStock.make({ stock }),
    followInitial: (stock) => stock
  })
  const pageOf = (kind: "spelled" | "starting") => {
    const view = { kind }
    return Html.component({ name: "StockPage", props: Stock, model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        StockForm.Form(h, {
          props: { initial: h.props },
          view: ({ reset, root, submit }) =>
            root(h.form).children(
              StockForm.Input(h, "count", view),
              StockForm.Errors(h),
              StockForm.Input(h, "weight"),
              reset(h.button).children("Reset"),
              submit(h.button).children("Save")
            )
        })
    })
  }

  const stock = (count: string, revision: number, weight = 1.5): Stock => ({ count, revision, weight })
  const count = page.getByRole("textbox", { name: "Count" })
  const weight = page.getByRole("textbox", { name: "Weight" })
  const saveStock = page.getByRole("button", { name: "Save" })
  const respond = (value: Stock) => {
    const pending = answer
    answer = Deferred.makeUnsafe()
    Effect.runSync(Deferred.succeed(pending, value))
  }

  const refuseStock = (path = "") => {
    const pending = answer
    answer = Deferred.makeUnsafe()
    Effect.runSync(Deferred.fail(pending, new OmegaForm.Rejected({ errors: [{ path, message: "Out of date" }] })))
  }

  const withStock = async (
    use: (setProps: (props: Stock) => void, container: HTMLElement) => Promise<void>,
    kind: "spelled" | "starting" = "starting"
  ) => {
    sent = []
    answer = Deferred.makeUnsafe()
    const container = document.createElement("div")
    document.body.append(container)
    const scope = Scope.makeUnsafe()
    const mount = BrowserHost.mountEffect(pageOf(kind), stock("1", 3), container)
    const root = Effect.runSync(Scope.provide(Effect.provide(mount, SaveStock.layer), scope))
    await use((props) => root.setProps(props), container)
    await Effect.runPromise(Scope.close(scope, Exit.void))
    container.remove()
  }

  it("an edit in the same instant as the submit stays", () =>
    withStock(async (_, container) => {
      await count.fill("2")
      const input = container.querySelector<HTMLInputElement>("[data-start]")!
      container.querySelector("form")!.requestSubmit()
      input.value = "3"
      input.dispatchEvent(new InputEvent("input", { bubbles: true }))
      await expect.poll(() => sent).toEqual([3])
      respond(stock("2", 4))
      await expect.element(count).toBeEnabled()
      await expect.element(count).toHaveValue("3")
      await expect.element(count).toHaveAttribute("data-start", "0")
      await saveStock.click()
      await expect.poll(() => sent).toEqual([3, 3])
      respond(stock("3", 5))
      await expect.element(count).toHaveAttribute("data-start", "1")
    }))

  it("a control knows when its field starts again, also from the same value", () =>
    withStock(async (setProps) => {
      await expect.element(count).toHaveAttribute("data-start", "0")
      await count.fill("2")
      setProps(stock("9", 9))
      await expect.element(count).toHaveValue("2")
      await expect.element(count).toHaveAttribute("data-start", "0")
      await page.getByRole("button", { name: "Reset" }).click()
      await expect.element(count).toHaveValue("9")
      await expect.element(count).toHaveAttribute("data-start", "1")
      await saveStock.click()
      respond(stock("9", 10))
      await expect.element(count).toHaveAttribute("data-start", "2")
      await expect.element(count).toHaveValue("9")
    }))

  it("the number input drops the text as it was typed once the form takes the answer", () =>
    withStock(async () => {
      await weight.fill("1.500")
      await expect.element(weight).toHaveValue("1.500")
      await saveStock.click()
      respond(stock("1", 4))
      await expect.element(weight).toHaveValue("1.5")
    }))

  it("takes a waiting initial once people undo their edit and leave the field", () =>
    withStock(async (setProps) => {
      await count.fill("12")
      setProps(stock("7", 4))
      await count.fill("1")
      await expect.element(count).toHaveFocus()
      await expect.element(count).toHaveValue("1")
      await userEvent.keyboard("{Tab}")
      await expect.element(count).toHaveValue("7")
      await expect.element(weight).toHaveFocus()
      await saveStock.click()
      await expect.poll(() => sent).toEqual([4])
    }))

  const isUntouched = async (text: string) => {
    await expect.element(count).toHaveValue(text)
    await expect.element(count).toHaveAttribute("data-start", "0")
  }

  it("a new initial waits while somebody writes the same value in another way", () =>
    withStock(async (setProps) => {
      await count.fill("1.0")
      setProps(stock("7", 4))
      await isUntouched("1.0")
      await userEvent.keyboard("0")
      await isUntouched("1.00")
      await userEvent.keyboard("{Tab}")
      await expect.element(count).toHaveValue("7")
      await expect.element(count).toHaveAttribute("data-start", "1")
      await expect.element(weight).toHaveFocus()
      await saveStock.click()
      await expect.poll(() => sent).toEqual([4])
    }, "spelled"))

  it("a new initial waits while people look at another window, and until they leave the control", () =>
    withStock(async (setProps, container) => {
      await count.fill("1.0")
      const input = container.querySelector<HTMLInputElement>("[data-start]")!
      // What the browser sends when people go to another window or tab.
      const lookAway = () => {
        input.dispatchEvent(new FocusEvent("blur"))
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
        expect(document.activeElement).toBe(input)
      }
      lookAway()
      setProps(stock("7", 4))
      await isUntouched("1.0")
      lookAway()
      setProps(stock("8", 5))
      await isUntouched("1.0")
      input.blur()
      await expect.element(count).toHaveValue("8")
    }, "spelled"))

  it("a refused save leaves another way to write the value alone, and the reason stays", () =>
    withStock(async (setProps, container) => {
      await count.fill("1.0")
      await userEvent.keyboard("{Enter}")
      await expect.poll(() => sent).toEqual([3])
      setProps(stock("7", 4))
      refuseStock()
      await expect.element(count).toBeEnabled()
      await isUntouched("1.0")
      const summary = container.querySelector<HTMLElement>("[data-omega-form=summary]")!
      await expect.element(summary).toHaveTextContent("The form includes errorsOut of date")
      await count.click()
      await userEvent.keyboard("{Tab}")
      await expect.element(count).toHaveValue("7")
      await expect.element(summary).toHaveTextContent("The form includes errorsOut of date")
    }, "spelled"))

  it("a field refused by the server keeps its value and its error until people move on", () =>
    withStock(async (setProps) => {
      await saveStock.click()
      await expect.poll(() => sent).toEqual([3])
      setProps(stock("7", 4))
      refuseStock("count")
      await expect.element(count).toHaveAttribute("aria-invalid", "true")
      await expect.element(count).toHaveValue("1")
      await userEvent.keyboard("{Tab}")
      await expect.element(count).toHaveValue("7")
      await expect.element(count).not.toHaveAttribute("aria-invalid", "true")
    }))
}
