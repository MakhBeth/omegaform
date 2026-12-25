import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export interface CodeMetrics {
  readonly file: string
  readonly lines: number
  readonly loc: number
  readonly bytes: number
  readonly chars: number
  readonly codeTokens: number
  readonly approxLlmTokens: number
}

const stripComments = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")

export const countLoc = (source: string): number =>
  stripComments(source)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0).length

export const countCodeTokens = (source: string): number => {
  const matches = source.match(/[A-Za-z_$][A-Za-z0-9_$]*|\d+(?:\.\d+)?|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[^\sA-Za-z0-9_$]/g)
  return matches?.length ?? 0
}

export const measureSource = (file: string, source: string): CodeMetrics => {
  const trimmed = source.trimEnd()
  const lines = trimmed === "" ? 0 : trimmed.split("\n").length
  return {
    file,
    lines,
    loc: countLoc(source),
    bytes: Buffer.byteLength(source, "utf8"),
    chars: source.length,
    codeTokens: countCodeTokens(source),
    approxLlmTokens: Math.ceil(source.length / 4)
  }
}

export const measureReferenceFiles = () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const files = [
    { label: "OmegaForm (AutoGen)", file: "omega-autogen.ts" },
    { label: "OmegaForm (explicit Input)", file: "omega-explicit.ts" },
    { label: "Manual Effect UI", file: "manual.ts" }
  ] as const

  return files.map(({ file, label }) => ({
    label,
    ...measureSource(file, readFileSync(join(here, file), "utf8"))
  }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = measureReferenceFiles()
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`)
}
