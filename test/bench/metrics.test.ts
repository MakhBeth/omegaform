import { describe, expect, it } from "vitest"
import { extractImportSpecifiers, lexTypeScript, measureSource } from "../../bench/agent/metrics.ts"

describe("bench/agent/metrics", () => {
  it("tokenizes compound operators as single tokens", () => {
    const tokens = lexTypeScript("const eq = (x: number) => x === 1 && x !== 2 ?? false")
    const values = tokens.map((t) => t.value)
    expect(values).toContain("=>")
    expect(values).toContain("===")
    expect(values).toContain("!==")
    expect(values).toContain("&&")
    expect(values).toContain("??")
  })

  it("ignores comments and scans template literal expressions", () => {
    const source = [
      "// a comment with import \"fake\"",
      "const url = \"https://example.com\" // trailing comment",
      "const msg = `hello ${a + b}`"
    ].join("\n")
    const values = lexTypeScript(source).map((t) => t.value)
    expect(values).not.toContain("fake")
    expect(values).toContain("a")
    expect(values).toContain("+")
    expect(values).toContain("b")
    expect(measureSource("sample.ts", source).loc).toBe(2)
  })

  it("normalizes trailing newlines identically when counting lines", () => {
    const base = "const a = 1\nconst b = 2"
    expect(measureSource("a.ts", base).lines).toBe(2)
    expect(measureSource("a.ts", `${base}\n`).lines).toBe(2)
  })

  it("extracts static, inline-type, and dynamic import specifiers accurately", () => {
    const source = [
      'import { type X, y } from "other"',
      'import type { Z } from "types-only"',
      'export { a } from "./local.ts"',
      'const m = import("./dyn.ts")',
      "const bad = import(variablePath)",
      'const ignored = "// import \\"commented\\""'
    ].join("\n")
    expect(extractImportSpecifiers(source)).toEqual([
      "other",
      "types-only",
      "./local.ts",
      "./dyn.ts",
      "<dynamic>"
    ])
  })
})
