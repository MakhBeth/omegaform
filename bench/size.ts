// What a form adds to a page, gzip. `pnpm bench:size` prints it, and `test/bench/size.test.ts` holds it to its limits.
// The limits hold for a Node from nodejs.org, as in CI. One built with another zlib gives sizes a few bytes apart.
// Every entry is bundled alone, once onto a page that already uses the common parts of Effect and once onto an empty
// one.
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { Effect, Semaphore } from "effect"
import { build } from "vite"
import { markPure } from "../scripts/mark-pure.ts"

// Vitest sets it to "test", and a bundle then has the code for development.
process.env["NODE_ENV"] = "production"

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..")

/** Where each feature lives. An entry that doesn't name a feature must not load its module. */
const features = {
  number: "form/number.ts",
  dates: "form/date.ts",
  select: "ui/inputs/select.ts",
  choices: "ui/inputs/radio.ts",
  rows: "form/rows.ts",
  autogen: "form/autogen.ts",
  summary: "form/errors.ts",
  status: "form/status.ts",
  save: "form/save.ts",
  posts: "core/form/posted.ts",
  leaving: "form/leaving.ts",
  shared: "init.ts"
}

type Feature = keyof typeof features

interface Entry {
  /** The features it uses. */
  readonly uses: ReadonlyArray<Feature>
  /** What it may add to a page with components, and to an empty one. */
  readonly limit: readonly [number, number]
  readonly code: string
}

/** A form of the modules. `top` is code beside it, at the top of the module. */
const modules = (body: string, top = "") => `
import { pipe } from "effect"
import * as AutoGen from "#src/AutoGen.ts"
import * as Feedback from "#src/Feedback.ts"
import * as Field from "#src/Field.ts"
import * as Form from "#src/Form.ts"
import * as Input from "#src/Input.ts"
import * as Leaving from "#src/Leaving.ts"
import * as Messages from "#src/Messages.ts"
import * as Posted from "#src/Posted.ts"
import * as Rows from "#src/Rows.ts"
const Example = Form.withMessages(Form.make("Example", schema), Messages.english)
${top}
export const run = page((h) => Example(h, { view: (form) => form.root(h.form).children(${body}) }))`

/** The same from the module of each part. `on` changes the form, and `top` imports what it takes. */
const small = (body: string, top = "", on = "Messages.withMessages(Form.make(\"Example\", schema), Messages.english)") => `
import * as Form from "#src/form/form.ts"
import * as Input from "#src/form/input.ts"
import * as Messages from "#src/form/messages.ts"
${top}
const Example = ${on}
export const run = page((h) => Example(h, { view: (form) => form.root(h.form).children(${body}) }))`

const smallModules = `
import { branch } from "#src/form/branch.ts"
import { date } from "#src/form/date.ts"
import * as Field from "#src/form/field.ts"
import * as Look from "#src/form/look.ts"
import { number } from "#src/form/number.ts"
import { withQuestion } from "#src/form/question.ts"
import { range } from "#src/form/range.ts"
import * as Rows from "#src/form/rows.ts"
import * as Save from "#src/form/save.ts"
import * as Texts from "#src/form/texts.ts"
import { time } from "#src/form/time.ts"`

const saved = `Save.withSave(Messages.withMessages(Form.make("Example", schema), Messages.english), () => null)`
const text = `Input.text(form, "name")`

/** The values of a form without one: `found` has what is wrong with them. */
const draft = (shown: string, top = "") => `
import * as Draft from "#src/Draft.ts"
${top}
export const run = page((h) => {
  const checked = Draft.check(Draft.set(Draft.make(schema), "name", "Ada"))
  const found = checked._tag === "Failure" ? checked.failure : []
  return h.form.attr("method", "post").children(h.input, String(${shown}))
})`

const full = `
import { OmegaForm } from "#src/index.ts"
const Example = OmegaForm.make("Example", schema, { save: () => null })
export const run = page((h) => Example.Form(h, { view: ({ root, submit }) => root(h.form).children(Example.Input(h, "name"), submit(h.button)) }))`

export const entries = {
  "a form without fields": { uses: [], limit: [3980, 13700], code: modules("") },
  "one text input": { uses: [], limit: [6000, 15750], code: modules(`Input.text(form, "name")`) },
  "one bound text input": {
    uses: [],
    limit: [6000, 15770],
    code: modules(`text("name")`, `const text = Input.text(Example, { required: true })`)
  },
  "one number input": { uses: ["number"], limit: [7860, 17620], code: modules(`Input.number(form, "age")`) },
  "a text and rows": {
    uses: ["rows"],
    limit: [7640, 17450],
    code: modules(`Input.text(form, "name"), Rows.make(form, "people").rows.map((row) => row.root(h.div))`)
  },
  "a text and a field of your own": {
    uses: [],
    limit: [6290, 15990],
    code: modules(`Input.text(form, "name"), Field.make(form, "email").input(h.input)`)
  },
  "a text, a summary and a status": {
    uses: ["summary", "status"],
    limit: [7690, 18110],
    code: modules(`Feedback.errors(form), Input.text(form, "name"), Feedback.status(form)`)
  },
  "fields drawn by themselves": {
    uses: ["number", "dates", "select", "choices", "rows", "autogen"],
    limit: [31590, 42250],
    code: modules("AutoGen.fields(form)")
  },
  "a text, and a question before leaving": {
    uses: ["leaving"],
    limit: [10110, 20510],
    code: modules(
      `Leaving.make(h, { view: ({ asking }) => h.div(Input.text(form, "name"), asking ? "Leave?" : null) })`,
      "export const Asking = Leaving.withQuestion(Example)"
    )
  },
  "a text, and a server that reads posts": {
    uses: ["posts"],
    limit: [14950, 24740],
    code: modules(
      `Input.text(form, "name")`,
      "const Sent = Form.withPosts(Example)\nexport const read = (entries) => Posted.read(Sent, entries)"
    )
  },
  "a draft, checked": { uses: [], limit: [8440, 9950], code: draft("found.length") },
  "a draft, in English": {
    uses: [],
    limit: [8740, 10240],
    code: draft("found.map((issue) => Messages.format(Messages.everything, issue))", `import * as Messages from "#src/Messages.ts"`)
  },
  "small: a text, own words": {
    uses: [],
    limit: [5940, 15640],
    code: small(text, "", `Messages.withMessages(Form.make("Example", schema), Messages.make({ "validation.empty": "x" }))`)
  },
  "small: a text, in English": { uses: [], limit: [6000, 15750], code: small(text) },
  "small: three texts, saved": {
    uses: ["save"],
    limit: [6690, 16450],
    code: small(
      `${text}, Input.text(form, "email"), Input.text(form, "message"), form.submit(h.button)`,
      smallModules,
      saved
    )
  },
  "small: a number too": { uses: ["number"], limit: [8030, 17770], code: small(`${text}, number(form, "age")`, smallModules) },
  "small: a date too": { uses: ["dates"], limit: [8170, 17930], code: small(`${text}, date(form, "email")`, smallModules) },
  "small: rows too": {
    uses: ["rows"],
    limit: [7630, 17430],
    code: small(`${text}, Rows.make(form, "people").rows.map((row) => row.root(h.div))`, smallModules)
  },
  "small: rows, without the blank ones": {
    uses: ["rows", "save"],
    limit: [8830, 18620],
    code: small(
      `${text}, Rows.make(form, "people").rows.map((row) => row.root(h.div))`,
      `${smallModules}\nimport { withoutUnfilledRows } from "#src/form/blank.ts"`,
      `withoutUnfilledRows(Messages.withMessages(Form.make("Example", schema), Messages.english))`
    )
  },
  "small: a time too": { uses: [], limit: [6810, 16530], code: small(`${text}, time(form, "email")`, smallModules) },
  "small: asks before leaving": {
    uses: [],
    limit: [6610, 16390],
    code: small(text, smallModules, `withQuestion(Messages.withMessages(Form.make("Example", schema), Messages.english))`)
  },
  "small: a secret too": {
    uses: [],
    limit: [7570, 17330],
    code: small(
      `${text}, Input.password(form, "email")`,
      `import { withSecrets } from "#src/form/secrets.ts"`,
      `withSecrets(Messages.withMessages(Form.make("Example", schema), Messages.english))`
    )
  },
  "small: drawn by a server": {
    uses: [],
    limit: [6320, 16050],
    code: small(
      text,
      `import { withHydration } from "#src/form/hydration.ts"`,
      `withHydration(Messages.withMessages(Form.make("Example", schema), Messages.english))`
    )
  },
  "small: takes posts": {
    uses: ["posts"],
    limit: [10230, 20020],
    code: small(
      text,
      `import { withPosts } from "#src/form/posted.ts"`,
      `withPosts(Messages.withMessages(Form.make("Example", schema), Messages.english))`
    )
  },
  "small: follows a changed initial": {
    uses: [],
    limit: [7480, 17200],
    code: small(
      text,
      `import { withFollowInitial } from "#src/form/follow.ts"`,
      `withFollowInitial(Messages.withMessages(Form.make("Example", schema), Messages.english))`
    )
  },
  "small: fields drawn by themselves": {
    uses: ["number", "dates", "select", "choices", "rows", "autogen"],
    limit: [31840, 42440],
    code: small("AutoGen.fields(form)", `import * as AutoGen from "#src/form/autogen.ts"`)
  },
  "small: a select too": {
    uses: ["select"],
    limit: [7890, 18300],
    code: small(
      `${text}, select(form, "email", { options: [{ value: "a", label: "A" }] })`,
      `import { select } from "#src/form/select.ts"`
    )
  },
  "small: checkboxes too": {
    uses: [],
    limit: [7740, 18150],
    code: small(
      `${text}, checkboxes(form, "people", { options: [{ value: "a", label: "A" }] })`,
      `import { checkboxes } from "#src/form/checkboxes.ts"`
    )
  },
  "small: a summary too": {
    uses: ["summary"],
    limit: [7470, 17900],
    code: small(
      `${text}, errors(form)`,
      `import { errors } from "#src/form/errors.ts"`
    )
  },
  "small: a status too": {
    uses: ["status"],
    limit: [6240, 15970],
    code: small(
      `${text}, status(form)`,
      `import { status } from "#src/form/status.ts"`
    )
  },
  "small: all so far, saved": {
    uses: ["number", "dates", "choices", "rows", "save"],
    limit: [15690, 26130],
    code: small(
      `${text}, number(form, "age"), date(form, "email"), branch(form, "message"),
        range(form, "age"), Texts.textarea(form, "message"), Field.make(form, "name").input(h.input),
        Rows.make(form, "people").rows.map((row) => row.root(h.div)), form.submit(h.button)`,
      smallModules,
      `Look.withClasses(${saved}, { input: "wide" })`
    )
  },
  "OmegaForm with one field": {
    uses: ["number", "dates", "select", "choices", "rows", "autogen", "summary", "status", "save", "posts", "shared"],
    limit: [39800, 50500],
    code: full
  }
} satisfies Readonly<Record<string, Entry>>

const bound = `const text = Input.text(Example, { required: true })`

/** Inputs that nobody draws. Next to a form without fields, each must add nothing at all. */
export const unused = {
  "rows bound at the top": `const people = Rows.make("people")\nconst home = Rows.optional("home")`,
  "a generated field": `const name = AutoGen.input("name")`,
  "a field without a form yet": `const name = Field.make("name")`,
  "a bound input": bound,
  "an extended one": `${bound}\nconst wide = Input.withDefaults(text, { attrs: { class: "wide" } })`,
  "one extended before it has a form": `const wide = Input.withDefaults(Input.text, { attrs: { class: "wide" } })`,
  "a field defined once": `const email = Input.email("email", { label: "E-mail" })`,
  "an input of the app": `const own = Input.make((h, field) => field.wrap(h.input))`,
  // A bundler can't see through these: they need the mark that Effect's own packages use too.
  "fields with other inputs": `const Own = /* @__PURE__ */ AutoGen.withInputs({ text: Input.text })`,
  "an input of the app, bound": `const own = Input.make((h, field) => field.wrap(h.input))\nconst bound = /* @__PURE__ */ own(Example)`,
  "one extended in a pipe": `${bound}\nconst wide = /* @__PURE__ */ text.pipe(Input.withDefaults({ required: true }))`
}

/** The same next to a small form, with the inputs that bring their own words. */
export const unusedSmall = {
  "a bound input": bound,
  "an extended one": `${bound}\nconst wide = Input.withDefaults(text, { attrs: { class: "wide" } })`,
  "a number and a date": `${smallModules}\nconst age = number("age")\nconst day = date(Example, { hint: "Today" })`,
  "an input of the app": `import { make } from "#src/form/renderer.ts"\nconst own = make((h, field) => field.wrap(h.input))`
}

const page = `
import { Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
const schema = Schema.Struct({
  name: Schema.NonEmptyString,
  email: Schema.String,
  age: Schema.Finite,
  message: Schema.String,
  people: Schema.Array(Schema.Struct({ name: Schema.String }))
})
const page = (view) => {
  const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Unknown })
    .make({ init: () => null, update: ($) => $.model, view })
  return (element) => BrowserHost.mountEffect(Page, {}, element)
}`
const none = `export const run = page((h) => h.form.attr("method", "post").children(h.input))`

// What an app's page has without a form: components that share and emit, commands, decoding, and focus on an error.
const app = `
import { Effect, Equal, Exit, Option, Result } from "effect"
import { Command, Component, Renderer, UiSchema, View } from "effect/ui"
import { FormFocusInvalid } from "effect/ui/kit"
const Message = UiSchema.TaggedEnum({ Sent: { value: Schema.String } })
const Box = Html.ref("Box", "form")
const Load = Command.make("Load", {}, () => Effect.gen(function*() {
  const refs = yield* Renderer.Refs
  const { box } = yield* Effect.all({ box: refs.lookup(Box) })
  if (Option.isSome(box)) yield* Effect.promise(async () => 1)
  return Component.noop
}))
const Shell = Html.component({
  name: "Shell",
  props: Schema.Struct({ items: Schema.optional(Schema.Array(Schema.String)) }),
  model: Schema.Struct({ value: Schema.Unknown, open: Schema.Boolean }),
  message: Message,
  events: Message,
  shares: { value: ({ model }) => model, receives: ["Sent"] },
  restore: false
}).make({
  init: () => ({ value: 1, open: true }),
  update: {
    Sent: ($, { value }) => value === ""
      ? $.evolve({ open: false }).run(FormFocusInvalid.make({ ref: Box }), Load.make())
      : $.evolve({ open: true }).emit(Message.Sent({ value })).run(Command.match(Load.make(), {
        onSuccess: () => Message.Sent({ value }),
        onFailure: () => Message.Sent({ value })
      }))
  },
  parts: (p) => ({
    root: View.wrapPart(p.part("form", (b) => b.ref(Box).attr("id", p.id("box")).on("submit", Message.Sent({ value: "" }))), (e) => e),
    text: p.part(["input"], (b) => b.value("").on("input", ({ value }) => Message.Sent({ value })))
  })
})
const Reader = Html.component({ name: "Reader", model: Schema.Null, message: Schema.Never, reads: { shell: { provider: Shell } } })
  .make({ init: () => null, update: ($) => $.model, view: (h) => h.p.children(String(h.reads.shell.open)) })
const Item = Schema.Struct({ name: Schema.String.check(Schema.isMinLength(2)), sizes: Schema.Union([Schema.Null, Schema.Array(Schema.Finite)]) })
globalThis.app = [Shell, Reader, (x) => Result.match(Schema.decodeUnknownResult(Item)(x, { errors: "all" }), {
  onSuccess: (value) => Equal.equals(value, x),
  onFailure: String
}), (x) => Exit.isSuccess(Schema.encodeUnknownExit(Schema.toCodecJson(Item))(x))]`

/** Each build holds every module of Effect in memory while it runs, so only two run at a time. */
const turns = Semaphore.makeUnsafe(2)

const bundle = (code: string, root: string) =>
  Effect.runPromise(turns.withPermits(1)(Effect.promise(() => bundleNow(code, root))))

const bundleNow = async (code: string, root: string) => {
  const src = `${root}/src/`
  const entry = `${root}/bench/size-entry.js`
  const out = await build({
    configFile: false,
    logLevel: "error",
    root,
    build: { write: false, minify: true, rolldownOptions: { input: entry, preserveEntrySignatures: "strict" } },
    plugins: [
      {
        name: "entry",
        enforce: "pre",
        resolveId: (id: string) => id === entry ? id : id.startsWith("#src/") ? src + id.slice("#src/".length) : undefined,
        load: (id: string) => id === entry ? code : undefined
      },
      // The published package carries these marks, so a page loads only what it uses.
      { name: "pure", transform: (text: string, id: string) => id.startsWith(src) && existsSync(id) ? markPure(text) : undefined }
    ]
  })
  const chunks = [out].flat().flatMap((built) => "output" in built ? built.output : [])
    .flatMap((file) => file.type === "chunk" ? [file] : [])
  // What the page loads at the start. A chunk behind `import()` comes later, so it doesn't count.
  const start = new Set(chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName))
  for (const name of start) {
    for (const next of chunks.find(({ fileName }) => fileName === name)?.imports ?? []) start.add(next)
  }
  return {
    length: chunks.reduce((sum, { code }) => sum + code.length, 0),
    size: chunks.reduce((sum, { code, fileName }) => start.has(fileName) ? sum + gzipSync(code).length : sum, 0),
    modules: chunks.flatMap(({ modules }) =>
      Object.entries(modules).flatMap(([id, { renderedLength }]) => renderedLength > 0 ? [id.slice(src.length)] : [])
    )
  }
}

/** What `code` at the top of a module adds to a page that never uses it, in characters. */
export const addedUnused = async (
  code: string,
  root = here,
  form: (body: string, top?: string) => string = modules
) => {
  // Its imports come first, and the form it may name is there by the time it runs.
  const [without, withIt] = await Promise.all([bundle(page + form(""), root), bundle(`${page + form("")}\n${code}`, root)])
  return withIt.length - without.length
}

export const addedUnusedSmall = (code: string) => addedUnused(code, here, small)

const starts = new Map<string, ReturnType<typeof bundle>>()

/** A page without a form, which is the same for every entry. */
const without = (start: string, root: string) => {
  const key = `${root}\n${start}`
  const known = starts.get(key) ?? bundle(`${start}\n${none}`, root)
  starts.set(key, known)
  return known
}

/** The size of one entry, and what is wrong with it. */
export const measure = async (name: string, { code, limit, uses }: Entry, root = here) => {
  const added = async (start: string) => {
    const [bare, withForm] = await Promise.all([without(start, root), bundle(start + code, root)])
    return { size: withForm.size - bare.size, modules: withForm.modules }
  }
  const [busy, empty] = await Promise.all([added(page + app), added(page)])
  const tooBig = (size: number, most: number, where: string) =>
    size > most ? [`"${name}" adds ${size} bytes to ${where}: ${size - most} over its limit of ${most}`] : []
  return {
    name,
    sizes: [busy.size, empty.size],
    problems: [
      ...tooBig(busy.size, limit[0], "a page with components"),
      ...tooBig(empty.size, limit[1], "an empty page"),
      ...Object.entries(features).flatMap(([feature, path]) => {
        const used = uses.some((name) => name === feature)
        if (empty.modules.includes(path) === used) return []
        return [
          used
            ? `"${name}" uses "${feature}", but doesn't load src/${path}. Has the file moved?`
            : `"${name}" loads "${feature}" (src/${path}), which it doesn't use`
        ]
      })
    ]
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = await Promise.all(Object.entries(entries).map(([name, entry]) => measure(name, entry)))
  console.log(`${"".padEnd(26)}page with components  empty page`)
  for (const { name, sizes } of results) console.log(name.padEnd(26), ...sizes.map((size) => String(size).padStart(19)))
  for (const [name, code] of Object.entries(unused)) console.log(`unused: ${name}`.padEnd(40), await addedUnused(code))
  for (const [name, code] of Object.entries(unusedSmall)) {
    console.log(`unused, small: ${name}`.padEnd(40), await addedUnusedSmall(code))
  }
  const problems = results.flatMap((result) => result.problems)
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exitCode = 1
}
