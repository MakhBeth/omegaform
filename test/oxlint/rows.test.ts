import { branchInputInMatch } from "../../src/oxlint/rules/branch-input-in-match.ts"
import { requireAddWithRows } from "../../src/oxlint/rules/require-add-with-rows.ts"
import { requireStatusWithRows } from "../../src/oxlint/rules/require-status-with-rows.ts"
import { drawn, input, page, tester } from "./tester.ts"

const people = (...children: ReadonlyArray<string>) =>
  page(`{ const people = array("people"); return root(h.form).children(${children.join(", ")}) }`)

const removable = "people.rows.map((p) => p.remove(h.button))"

tester.run("require-status-with-rows", requireStatusWithRows, {
  valid: [
    people(removable, "A.Status(h)"),
    people("people.rows.map((p) => p.root(h.div))"),
    people("people.rows.map((p) => p.root(h.div))", "Arr.remove(values.tags, 0)"),
    people(removable, "fields(h)")
  ],
  invalid: [
    { code: people(removable), errors: [{ messageId: "missing" }] },
    { code: people("people.rows.map(({ remove }) => remove(h.button))"), errors: [{ messageId: "missing" }] },
    {
      code: page(`{ const { rows } = array("people"); return root(h.form).children(rows.map((p) => p.remove(h.button))) }`),
      errors: [{ messageId: "missing" }]
    },
    { code: drawn(`array("people").rows.map((p) => p.remove(h.button))`), errors: [{ messageId: "missing" }] },
    {
      code: page(`{ const rows = array("people").rows; return root(h.form).children(rows.map((p) => p.remove(h.button))) }`),
      errors: [{ messageId: "missing" }]
    },
    {
      code: people(`people.rows.map((person) => {
        const phones = array(\`\${person.path}.phones\`)
        return phones.rows.map((phone) => phone.remove(h.button))
      })`),
      errors: [{ messageId: "missing" }]
    }
  ]
})

const rows = "people.rows.map((p) => p.root(h.div))"
const direct = `array("people").rows.map((p) => p.root(h.div))`

tester.run("require-add-with-rows", requireAddWithRows, {
  valid: [
    people(rows, "people.add(h.button)"),
    people(rows, "drawAdd(people)"),
    people(rows, "fields(h)"),
    people("people.error(h.p)"),
    page(`{ const rows = array("people").rows
      return root(h.form).children(rows.length === 0 ? "Nobody" : null, A.AutoGen(h, { pick: ["people"] })) }`),
    people("h.h2(`People: ${people.rows.length}`)", `A.AutoGen(h, { pick: ["people"] })`),
    page(`{ const { rows, add } = array("people")
      return root(h.form).children(rows.map((p) => p.root(h.div)), add(h.button)) }`),
    drawn(direct, `array("people").add(h.button)`)
  ],
  invalid: [
    { code: people(rows), errors: [{ messageId: "missing", data: { list: "people" } }] },
    {
      code: page(`{ const { rows } = array("people"); return root(h.form).children(rows.map((p) => p.root(h.div))) }`),
      errors: [{ messageId: "missing", data: { list: `array("people")` } }]
    },
    { code: drawn(direct), errors: [{ messageId: "missing", data: { list: `array("people")` } }] },
    {
      code: people(rows, `array("pets").add(h.button)`),
      errors: [{ messageId: "missing", data: { list: "people" } }]
    },
    {
      // Two lists of phones: only the one of the companies has a button.
      code: drawn(
        "team.map((row) => array(`${row.path}.phones`).rows.map((p) => p.root(h.div)))",
        "firms.map((row) => [array(`${row.path}.phones`).rows.map((p) => p.root(h.div)), array(`${row.path}.phones`).add(h.button)])"
      ),
      errors: [{ messageId: "missing", data: { list: "array(`${row.path}.phones`)" } }]
    }
  ]
})

const address = input("address")
const street = input("address.street")
const matched = `M.value(tag()).pipe(M.tag("Pickup", () => ${address}), M.tag("Home", () => ${street}))`
const at = (path: string) => `A.Input(h, \`${path}\`)`

tester.run("branch-input-in-match", branchInputInMatch, {
  valid: [
    drawn(`Match.value(tag()).pipe(Match.tag("Pickup", () => ${address}), Match.tag("Home", () => ${street}))`),
    page(`root(h.form).children(${matched})`, { before: `import { Match as M } from "effect"` }),
    page(`root(h.form).children(${matched})`, { before: `import * as M from "effect/Match"` }),
    drawn(`Boolean.match(home, { onFalse: () => ${address}, onTrue: () => ${street} })`),
    drawn(`home ? ${street} : ${address}`),
    drawn(`home && ${street}`, `pickup && ${address}`),
    page(`{ if (home) { return root(h.form).children(${street}) } else { return root(h.form).children(${address}) } }`),
    page(`{ if (home) return root(h.form).children(${street})\nreturn root(h.form).children(${address}) }`),
    page(`{ switch (kind) { case "home": return root(${street}); default: return root(${address}) } }`),
    page(`{ const a = ${address}; const b = ${street}; return root(h.form).children(home ? b : a) }`),
    drawn(address),
    drawn(address, input("addressee")),
    drawn(address, `B.Input(h, "address.street")`),
    people(
      `people.rows.map((row) => ${at("${row.path}.address")})`,
      `companies.rows.map((row) => ${at("${row.path}.address.street")})`
    ),
    people(`people.rows.map((p) => {
      const base = p.path
      return [${at("${base}.address")}, ${at("${base}.address.street")}]
    })`),
    people(input("people"), `people.rows.map((p) => ${at("people.${p.index}.name")})`),
    drawn("A.Input(h, path)", `A.Input(h, path + ".street")`)
  ],
  invalid: [
    {
      code: drawn(address, street),
      errors: [
        { messageId: "outside", data: { path: "address", other: "address.street" } },
        { messageId: "outside", data: { path: "address.street", other: "address" } }
      ]
    },
    {
      code: drawn(`Match.value(tag()).pipe(Match.tag("Home", () => ${street}))`, address),
      errors: [{ messageId: "outside", data: { path: "address", other: "address.street" } }]
    },
    {
      code: people(`people.rows.map((p) => [${at("${p.path}.address")}, ${at("${p.path}.address.street")}])`),
      errors: [{ messageId: "outside" }, { messageId: "outside" }]
    }
  ]
})
