import { Effect, Schema, Scope } from "effect"
import { Renderer } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { OmegaForm } from "../src/index.ts"

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type Leading = Exclude<Digit, 0>
// Up to 1000 fields, `f0` to `f999`.
type Name = `f${Digit}` | `f${Leading}${Digit}` | `f${Leading}${Digit}${Digit}`

export interface Tally {
  readonly decodes: number
  readonly views: Readonly<Record<string, number>>
  readonly flushes: ReadonlyArray<number>
}

export interface Bench {
  /** Milliseconds to mount the form. */
  readonly mounted: number
  /** Milliseconds from the `input` event to the DOM showing the change. */
  readonly edit: (value: string) => Promise<number>
  readonly submit: () => Promise<void>
  /** What happened since the last `take`. */
  readonly take: () => Tally
}

declare global {
  interface Window {
    bench?: Bench
  }
}

let decodes = 0
let views = new Map<string, number>()
let flushes: Array<number> = []

const params = new URLSearchParams(location.search)
const size = Math.min(1000, Number(params.get("fields") ?? 100))
// SAFETY: `index` stays below 1000.
const names = Array.from({ length: size }, (_, index) => `f${index}` as Name)
const last = names.at(-1)
const Text = Schema.String.check(Schema.isMinLength(1))
// A full decode runs each field's checks once. Metadata asks with other options, whether a field refuses "".
const Counted = Schema.String.check(
  Schema.makeFilter((_value, _ast, options) => {
    if (options.errors === "all") decodes++
    return true
  }),
  Schema.isMinLength(1)
)
// SAFETY: the record has exactly the names, each a string field.
const fields = Object.fromEntries(names.map((name) => [name, name === last ? Counted : Text])) as Record<
  Name,
  typeof Text
>
const Hundred = Schema.Struct(fields)

const Bench = OmegaForm.init().make("Bench", Hundred)

const Page = Html.component({ name: "BenchPage", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Bench.Form(h, {
      view: ({ isValid, root, submit, values }) =>
        root(h.form).children(
          // SAFETY: every name is a string field like `f0`. Checking the union of 1000 is too deep for TypeScript.
          params.has("auto") ? Bench.AutoGen(h) : names.map((name) => Bench.Input(h, name as "f0")),
          Bench.Errors(h),
          h.output.attr("id", "probe").children(`${values.f0 ?? ""}|${String(isValid)}`),
          submit(h.button).children("Save")
        )
    })
})

const counting = params.has("count")

const Slow = Renderer.slowPhases({
  view: counting ? -1 : undefined,
  flush: -1,
  onSlow: (slow) => {
    if (slow.phase === "flush") flushes.push(slow.duration)
    else if (slow.phase === "view") views.set(slow.component, (views.get(slow.component) ?? 0) + 1)
  }
})

const probe = () => document.getElementById("probe")!

const changed = (target: Node, ready: () => boolean) =>
  new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!ready()) return
      observer.disconnect()
      resolve()
    })
    observer.observe(target, { childList: true, characterData: true, subtree: true, attributes: true })
  })

const edit = async (value: string) => {
  const field = document.querySelector<HTMLInputElement>("input[name=\"f0\"]")!
  const before = probe().textContent
  const shown = changed(probe(), () => probe().textContent !== before)
  field.value = value
  const start = performance.now()
  field.dispatchEvent(new Event("input", { bubbles: true }))
  await shown
  return performance.now() - start
}

const submit = async () => {
  const form = document.querySelector("form")!
  const shown = changed(form, () => form.querySelectorAll("[role=alert] li").length > 0)
  document.querySelector<HTMLButtonElement>("button[type=submit]")!.click()
  await shown
}

const take = (): Tally => {
  const tally = { decodes, views: Object.fromEntries(views), flushes }
  decodes = 0
  views = new Map()
  flushes = []
  return tally
}

const start = performance.now()
await Effect.runPromise(
  BrowserHost.mountEffect(Page, {}, document.getElementById("app")!).pipe(
    Effect.provide(Slow),
    Scope.provide(Scope.makeUnsafe())
  )
)
const mounted = performance.now() - start
take()
window.bench = { mounted, edit, submit, take }
