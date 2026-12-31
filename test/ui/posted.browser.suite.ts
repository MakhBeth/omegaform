import { Effect, Exit, Schema, Scope } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import type { OmegaForm } from "../../src/index.ts"

interface Subject {
  readonly OmegaForm: typeof OmegaForm
  readonly draftIn: (state: OmegaForm.Posted) => unknown
  /** The paths with an error. */
  readonly shownIn: (state: OmegaForm.Posted) => ReadonlyArray<string>
}

export const tests = ({ draftIn, OmegaForm, shownIn }: Subject) => {
  const Letters = Schema.Literals(["x", "y", "z"])

  const Every = Schema.Struct({
    text: Schema.String,
    notes: Schema.String,
    number: Schema.Finite,
    range: Schema.Finite,
    yes: Schema.Boolean,
    no: Schema.Boolean,
    radio: Letters,
    select: Letters,
    autocomplete: Letters,
    checkboxes: Schema.Array(Letters),
    multiple: Schema.Array(Letters),
    chips: Schema.Array(Letters),
    date: Schema.DateFromString,
    time: Schema.String
  })

  const EveryForm = OmegaForm.init().make("EveryForm", Every)

  const full: typeof Every.Encoded = {
    text: "Ada",
    notes: "one\ntwo",
    number: 1.5,
    range: 7,
    yes: true,
    no: false,
    radio: "y",
    select: "y",
    autocomplete: "y",
    checkboxes: ["x", "z"],
    multiple: ["x", "z"],
    chips: ["x", "z"],
    date: "2024-02-03",
    time: "09:30"
  }

  const EveryPage = Html.component({
    name: "EveryPage",
    props: Schema.Struct({
      initial: Schema.optional(Schema.toEncoded(Every)),
      attrs: Schema.Record(Schema.String, Schema.String)
    }),
    model: Schema.Null,
    message: Schema.Never
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { attrs, initial } = h.props
      return EveryForm.Form(h, {
        props: { initial },
        view: ({ root }) =>
          root(h.form).children(
            EveryForm.Input(h, "text", { attrs }),
            EveryForm.Input(h, "notes", { kind: "textarea", attrs }),
            EveryForm.Input(h, "number", { attrs }),
            EveryForm.Input(h, "range", { kind: "range", attrs }),
            EveryForm.Input(h, "yes", { attrs }),
            EveryForm.Input(h, "no", { attrs }),
            EveryForm.Input(h, "radio", { attrs }),
            EveryForm.Input(h, "select", { kind: "select", attrs }),
            EveryForm.Input(h, "autocomplete", { kind: "autocomplete", attrs }),
            EveryForm.Input(h, "checkboxes", { attrs }),
            EveryForm.Input(h, "multiple", { kind: "multiple", attrs }),
            EveryForm.Input(h, "chips", { kind: "autocompletemultiple", attrs }),
            EveryForm.Input(h, "date", { attrs }),
            EveryForm.Input(h, "time", { kind: "time", attrs })
          )
      })
    }
  })

  const Team = Schema.Struct({ people: Schema.Array(Schema.Struct({ name: Schema.String, size: Letters })) })
  const TeamForm = OmegaForm.init().make("TeamForm", Team)
  const team: typeof Team.Encoded = {
    people: [{ name: "Ada", size: "x" }, { name: "Grace", size: "y" }, { name: "Joan", size: "z" }]
  }

  const TeamPage = Html.component({ name: "TeamPage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      TeamForm.Form(h, {
        props: { initial: team },
        view: ({ root }) => root(h.form).children(TeamForm.AutoGen(h), TeamForm.Status(h))
      })
  })

  const scopes: Array<Scope.Closeable> = []
  const containers: Array<Element> = []

  const mounted = async (mount: (container: Element) => Effect.Effect<unknown, never, Scope.Scope>) => {
    const container = document.body.appendChild(document.createElement("div"))
    const scope = Scope.makeUnsafe()
    containers.push(container)
    scopes.push(scope)
    await Effect.runPromise(Effect.provideService(mount(container), Scope.Scope, scope))
    return container.querySelector("form")!
  }

  afterEach(async () => {
    for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void))
    for (const container of containers.splice(0)) container.remove()
  })

  const drawn = (initial?: typeof Every.Encoded, attrs: Record<string, string> = {}) =>
    mounted((container) => BrowserHost.mountEffect(EveryPage, { initial, attrs }, container))

  const decoded = Schema.decodeSync(Every)(full)

  it("reads what the browser sends for every control", async () => {
    const posted = OmegaForm.read(EveryForm, new FormData(await drawn(full)))
    expect(shownIn(posted.state)).toEqual([])
    expect(posted.ok && posted.value).toEqual(decoded)
  })

  it("reads controls people emptied, over an initial value", async () => {
    const posted = OmegaForm.read(EveryForm, new FormData(await drawn()), { initial: full })
    expect(draftIn(posted.state)).toMatchObject({ text: "", notes: "", yes: false, no: false, checkboxes: [], multiple: [], chips: [] })
    expect(draftIn(posted.state)).not.toHaveProperty("radio")
    expect(shownIn(posted.state)).toEqual(["number", "radio", "select", "autocomplete", "date"])
  })

  it("leaves disabled controls at their initial value", async () => {
    const data = new FormData(await drawn(undefined, { disabled: "" }))
    expect([...data.keys()]).toEqual([])
    const posted = OmegaForm.read(EveryForm, data, { initial: full })
    expect(posted.ok && posted.value).toEqual(decoded)
  })

  it("keeps the choice of every row when one goes", async () => {
    const form = await mounted((container) => BrowserHost.mountEffect(TeamPage, {}, container))
    await page.getByRole("button", { name: /Remove/ }).first().click()
    await expect.poll(() => form.querySelectorAll("[data-omega-form=row]").length).toBe(2)
    const posted = OmegaForm.read(TeamForm, new FormData(form))
    expect(posted.ok && posted.value).toEqual({ people: team.people.slice(1) })
  })
}
