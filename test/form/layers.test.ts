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
  "form/attrs": [],
  "form/form": ["core/form/check", "core/form/draft", "core/form/model", "form/unsaved"],
  "form/input": ["core/form/draft", "core/form/read", "form/attrs", "form/classes", "form/form"]
} satisfies Readonly<Record<string, ReadonlyArray<string>>>

const above = {
  "core/form/json": [],
  "core/form/starts": ["core/form/model", "core/form/rows"],
  "core/form/row-edits": ["core/form/draft", "core/form/model", "core/form/read", "core/form/rows"],
  "form/types": [],
  "form/input-types": [],
  "core/form/meta": [
    "core/form/date-words",
    "core/form/draft",
    "core/form/limits",
    "core/form/read",
    "core/form/secrets"
  ],
  "core/form/words": [],
  "core/form/rows": ["core/form/read"],
  "core/form/outline": ["core/form/draft", "core/form/read", "core/form/rows"],
  "core/form/blank": [
    "core/form/check",
    "core/form/draft",
    "core/form/read",
    "core/form/rows",
    "core/form/unions"
  ],
  "core/form/missing": ["core/form/draft", "core/form/read", "core/form/rows"],
  "core/form/limits": ["core/form/read"],
  "core/form/half": [],
  "core/form/days": ["core/form/draft", "core/form/half", "core/form/walk"],
  "core/form/unions": ["core/form/draft", "core/form/read"],
  "core/form/walk": ["core/form/draft", "core/form/read"],
  "core/form/issue": ["core/form/read", "core/form/words"],
  "core/form/branch": ["core/form/days", "core/form/draft", "core/form/half", "core/form/read", "core/form/unions"],
  "core/form/choices": ["core/form/read"],
  "core/form/choice-words": ["core/form/read", "core/form/words"],
  "core/form/number-words": ["core/form/half", "core/form/limits", "core/form/read", "core/form/words"],
  "core/form/date-words": ["core/form/read", "core/form/draft", "core/form/half", "core/form/limits", "core/form/words"],
  "core/form/email-words": ["core/form/read", "core/form/words"],
  "core/form/time-words": ["core/form/half", "core/form/words"],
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
  "form/dictionary": [],
  "form/messages": ["form/dictionary", "core/form/issue", "form/form"],
  "form/valid": [],
  "form/language": ["form/dictionary", "form/messages"],
  "form/english": ["form/dictionary", "core/form/all", "form/messages"],
  "form/typed": ["form/form"],
  "form/numeric": ["core/form/limits", "form/input"],
  "form/number": [
    "core/form/half",
    "core/form/number-words",
    "form/attrs",
    "form/classes",
    "form/form",
    "form/input",
    "form/numeric",
    "form/typed"
  ],
  "form/range": ["core/form/number-words", "form/choice", "form/input", "form/numeric"],
  "form/texts": ["form/attrs", "form/classes", "form/input"],
  "form/parts-at": ["form/form"],
  "form/section": ["core/form/draft", "form/form", "form/parts-at", "form/rows"],
  "form/field": ["core/form/read", "form/form", "form/input", "form/parts-at"],
  "form/date": [
    "core/form/date-words",
    "core/form/days",
    "core/form/half",
    "form/classes",
    "form/form",
    "form/input",
    "form/typed"
  ],
  "form/email": ["core/form/email-words", "form/attrs", "form/input"],
  "form/time": [
    "core/form/half",
    "core/form/time-words",
    "form/attrs",
    "form/classes",
    "form/form",
    "form/input",
    "form/typed"
  ],
  "form/branch": [
    "core/form/branch",
    "core/form/rows",
    "core/form/choice-words",
    "core/form/draft",
    "core/form/read",
    "form/choice",
    "form/form",
    "form/input",
    "form/unions"
  ],
  "form/unions": ["core/form/unions", "form/form"],
  "form/rows": ["core/form/row-edits", "core/form/draft", "core/form/read", "core/form/rows", "core/form/rows-words", "form/classes", "form/form", "form/parts-at"],
  "form/look": ["form/classes", "form/form", "form/input"],
  "form/summary": ["form/classes"],
  "form/errors": [
    "core/form/read",
    "core/form/rows",
    "core/form/rows-words",
    "form/classes",
    "form/form",
    "form/input",
    "form/summary"
  ],
  "form/autogen": [
    "core/form/blank",
    "core/form/missing",
    "core/form/model",
    "core/form/outline",
    "core/form/read",
    "core/form/rows-words",
    "form/any",
    "form/classes",
    "form/form",
    "form/input",
    "form/rows",
    "form/section"
  ],
  "form/status": ["core/form/rows", "form/classes", "form/form"],
  "form/choice": [
    "core/form/choice-words",
    "core/form/choices",
    "core/form/draft",
    "core/form/read",
    "form/form",
    "form/input"
  ],
  "form/renderer": [
    "form/beside",
    "form/press",
    "core/form/all",
    "core/form/date-words",
    "core/form/half",
    "core/form/meta",
    "core/form/number-words",
    "core/form/read",
    "core/form/starts",
    "core/form/time-words",
    "form/branch",
    "form/choice",
    "form/date",
    "form/form",
    "form/input",
    "form/numeric",
    "form/unions"
  ],
  "form/any": [
    "form/beside",
    "core/form/all",
    "core/form/choices",
    "core/form/draft",
    "core/form/limits",
    "core/form/meta",
    "core/form/read",
    "form/branch",
    "form/checkbox",
    "form/choice",
    "form/date",
    "form/email",
    "form/input",
    "form/number",
    "form/range",
    "form/renderer",
    "form/texts",
    "form/time",
    "form/typed"
  ],
  "form/beside": ["form/classes", "form/input"],
  "form/checkbox": ["form/beside", "core/form/choice-words", "form/choice", "form/input"],
  "form/select": ["form/choice"],
  "form/radio": ["form/choice"],
  "form/checkboxes": ["form/choice"],
  "form/multiple": ["form/choice"],
  "form/autocomplete": ["form/choice", "form/press"],
  "form/press": ["form/form"],
  "form/save": [
    "form/press",
    "core/form/model",
    "form/form"
  ],
  "form/blank": ["core/form/blank", "form/form", "form/save"],
  "form/rejected": [],
  "form/write": ["core/form/row-edits", "form/form"],
  "core/form/posted": [
    "core/form/all",
    "core/form/blank",
    "core/form/branch",
    "core/form/days",
    "core/form/draft",
    "core/form/half",
    "core/form/meta",
    "core/form/missing",
    "core/form/read",
    "core/form/secrets",
    "core/form/unions"
  ],
  "form/posted": [
    "core/form/all",
    "core/form/blank",
    "core/form/choices",
    "core/form/json",
    "core/form/meta",
    "core/form/model",
    "core/form/posted",
    "form/attrs",
    "form/form"
  ],
  "form/follow": ["core/form/starts", "form/form", "form/reset"],
  "form/hydration": ["core/form/json", "form/form"],
  "form/reset": ["core/form/draft", "core/form/starts", "form/form"],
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
