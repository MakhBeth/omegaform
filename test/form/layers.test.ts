import { readdirSync, readFileSync } from "node:fs"
import { assert, describe, it } from "@effect/vitest"

/** What each module may load. The small form is the first group, and knows nothing above it. */
const small = {
  "core/form/read": [],
  "core/form/draft": ["core/form/read"],
  "core/form/check": ["core/form/read"],
  "core/form/model": [],
  "form/unsaved": [],
  "form/classes": [],
  "form/form": ["core/form/check", "core/form/draft", "core/form/model", "form/unsaved"],
  "form/input": ["core/form/draft", "core/form/read", "form/classes", "form/form"]
} satisfies Readonly<Record<string, ReadonlyArray<string>>>

const above = {
  "core/form/json": [],
  "core/form/words": [],
  "core/form/limits": [],
  "core/form/half": [],
  "core/form/days": ["core/form/draft", "core/form/half", "core/form/walk"],
  "core/form/unions": ["core/form/draft", "core/form/read"],
  "core/form/walk": ["core/form/draft", "core/form/read"],
  "core/form/issue": ["core/form/read", "core/form/words"],
  "core/form/branch": ["core/form/days", "core/form/draft", "core/form/half", "core/form/read", "core/form/unions"],
  "core/form/choices": ["core/form/read"],
  "core/form/choice-words": ["core/form/read", "core/form/words"],
  "core/form/number-words": ["core/form/half", "core/form/limits", "core/form/read", "core/form/words"],
  "core/form/date-words": ["core/form/draft", "core/form/half", "core/form/limits", "core/form/words"],
  "core/form/email-words": ["core/form/read", "core/form/words"],
  "core/form/time-words": ["core/form/half", "core/form/words"],
  "core/form/rows": ["core/form/read"],
  "core/form/rows-words": ["core/form/words"],
  "core/form/secrets": ["core/form/check", "core/form/read"],
  "core/form/all": [
    "core/form/check",
    "core/form/choice-words",
    "core/form/date-words",
    "core/form/email-words",
    "core/form/issue",
    "core/form/number-words",
    "core/form/rows-words",
    "core/form/secrets",
    "core/form/time-words",
    "core/form/unions",
    "core/form/walk"
  ],
  "form/messages": ["core/form/issue", "form/form"],
  "form/english": ["core/form/all", "form/messages"],
  "form/typed": ["form/form"],
  "form/number": ["core/form/half", "core/form/number-words", "form/input", "form/typed"],
  "form/date": ["core/form/date-words", "core/form/days", "core/form/half", "form/input", "form/typed"],
  "form/email": ["core/form/email-words", "form/input"],
  "form/time": ["core/form/half", "core/form/time-words", "form/form", "form/input", "form/typed"],
  "form/branch": ["core/form/branch", "core/form/choice-words", "core/form/read", "form/form", "form/input", "form/unions"],
  "form/unions": ["core/form/unions", "form/form"],
  "form/rows": ["core/form/draft", "core/form/read", "core/form/rows", "core/form/rows-words", "form/form"],
  "form/summary": ["form/classes"],
  "form/errors": ["core/form/read", "core/form/rows", "form/classes", "form/form", "form/input", "form/summary"],
  "form/status": ["core/form/rows", "form/classes", "form/form"],
  "form/choice": ["core/form/choice-words", "core/form/choices", "core/form/draft", "form/input"],
  "form/checkbox": ["core/form/choice-words", "form/choice", "form/input"],
  "form/select": ["form/choice"],
  "form/radio": ["form/choice"],
  "form/checkboxes": ["form/choice"],
  "form/multiple": ["form/choice"],
  "form/autocomplete": ["form/choice"],
  "form/save": ["form/form"],
  "form/rejected": [],
  "form/write": ["form/form"],
  "form/hydration": ["core/form/json", "form/form"],
  "form/reset": ["core/form/draft", "core/form/model", "form/form"],
  "form/question": ["form/form", "form/reset"],
  "form/leaving": ["form/unsaved"],
  "form/secrets": ["core/form/check", "core/form/secrets", "form/form"]
} satisfies Readonly<Record<string, ReadonlyArray<string>>>

const src = `${import.meta.dirname}/../../src/`

const importsOf = (name: string) =>
  [...readFileSync(`${src}${name}.ts`, "utf8").matchAll(/^(?:import|export) (?!type )[^;"]*? from "(\.[^"]+)"/gm)]
    .map(([, path = ""]) => new URL(path, `file:///${name}.ts`).pathname.slice(1, -3))

const isOurs = (path: string) => path in small || path in above

describe("each module loads only what is below it", () => {
  it.each(Object.entries({ ...small, ...above }))("%s", (name, allowed: ReadonlyArray<string>) => {
    assert.deepStrictEqual(importsOf(name).filter((path) => isOurs(path) && !allowed.includes(path)), [])
  })

  it.each(Object.keys(small))("%s takes nothing but paths from anywhere else", (name) => {
    assert.deepStrictEqual(importsOf(name).filter((path) => !(path in small) && path !== "core/path"), [])
  })

  it("and every module is in the list", () => {
    const files = ["core/form", "form"].flatMap((folder) =>
      readdirSync(src + folder).map((file) => `${folder}/${file.replace(/\.ts$/, "")}`))
    assert.deepStrictEqual(files.filter((name) => !isOurs(name)), [])
  })
})
