import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export const CORE_TEST_COUNT = 7
export const UX_TEST_COUNT = 6
export const EXPECTED_TEST_COUNT = CORE_TEST_COUNT + UX_TEST_COUNT

export interface CodeMetrics {
  readonly file: string
  readonly lines: number
  readonly loc: number
  readonly bytes: number
  readonly tsTokens: number
}

export interface LexToken {
  readonly kind: "ident" | "string" | "number" | "punct"
  readonly value: string
  readonly line: number
}

const isIdentStart = (code: number) =>
  (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36

const isIdentPart = (code: number) =>
  isIdentStart(code) || (code >= 48 && code <= 57)

const isDigit = (code: number) => code >= 48 && code <= 57

const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "in",
  "of",
  "typeof",
  "void",
  "delete",
  "new",
  "else",
  "do",
  "yield",
  "await"
])

const REGEX_PREV_PUNCT = new Set([
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "=",
  "!",
  "?",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "%",
  "<",
  ">",
  "=>",
  "==",
  "===",
  "!=",
  "!==",
  "&&",
  "||",
  "??"
])

const MULTI_CHAR_OPS = [
  ">>>=",
  "===",
  "!==",
  ">>>",
  "...",
  "&&=",
  "||=",
  "??=",
  "**=",
  "<<=",
  ">>=",
  "=>",
  "<=",
  ">=",
  "==",
  "!=",
  "&&",
  "||",
  "??",
  "?.",
  "++",
  "--",
  "**",
  "<<",
  ">>",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "::"
] as const

const canStartRegex = (prev: LexToken | undefined): boolean =>
  prev === undefined
  || (prev.kind === "punct" && REGEX_PREV_PUNCT.has(prev.value))
  || (prev.kind === "ident" && REGEX_PREV_KEYWORDS.has(prev.value))

/** Tokenizes TypeScript source, skipping comments and handling templates, regexes, and compound operators. */
export const lexTypeScript = (source: string): ReadonlyArray<LexToken> => {
  const tokens: Array<LexToken> = []
  const templateBraceDepths: Array<number> = []
  let i = 0
  let line = 1
  let braceDepth = 0

  const scanTemplateChunk = (startQuote: boolean) => {
    const startLine = line
    const start = i
    if (startQuote) i++
    while (i < source.length) {
      const ch = source[i]
      if (ch === "\\") {
        if (source[i + 1] === "\n") line++
        i += 2
        continue
      }
      if (ch === "`") {
        i++
        tokens.push({ kind: "string", value: source.slice(start, i), line: startLine })
        return
      }
      if (ch === "$" && source[i + 1] === "{") {
        i += 2
        tokens.push({ kind: "string", value: source.slice(start, i), line: startLine })
        braceDepth++
        templateBraceDepths.push(braceDepth)
        return
      }
      if (ch === "\n") line++
      i++
    }
    tokens.push({ kind: "string", value: source.slice(start, i), line: startLine })
  }

  while (i < source.length) {
    const ch = source[i]!
    const next = source[i + 1]
    if (ch === "\n") {
      line++
      i++
      continue
    }
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++
      continue
    }
    if (ch === "/" && next === "/") {
      i += 2
      while (i < source.length && source[i] !== "\n") i++
      continue
    }
    if (ch === "/" && next === "*") {
      i += 2
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") line++
        i++
      }
      i += 2
      continue
    }
    if (ch === '"' || ch === "'") {
      const quote = ch
      const startLine = line
      const start = i++
      while (i < source.length) {
        const cur = source[i]
        if (cur === "\\") {
          if (source[i + 1] === "\n") line++
          i += 2
          continue
        }
        if (cur === quote) {
          i++
          break
        }
        if (cur === "\n") line++
        i++
      }
      tokens.push({ kind: "string", value: source.slice(start, i), line: startLine })
      continue
    }
    if (ch === "`") {
      scanTemplateChunk(true)
      continue
    }
    if (ch === "}" && templateBraceDepths.at(-1) === braceDepth) {
      templateBraceDepths.pop()
      braceDepth--
      i++
      scanTemplateChunk(false)
      continue
    }
    if (ch === "/" && canStartRegex(tokens.at(-1))) {
      const startLine = line
      const start = i++
      let inClass = false
      while (i < source.length) {
        const cur = source[i]
        if (cur === "\\") {
          i += 2
          continue
        }
        if (cur === "[") inClass = true
        else if (cur === "]") inClass = false
        else if (cur === "/" && !inClass) {
          i++
          while (i < source.length && isIdentStart(source.charCodeAt(i))) i++
          break
        } else if (cur === "\n") {
          break
        }
        i++
      }
      tokens.push({ kind: "string", value: source.slice(start, i), line: startLine })
      continue
    }
    const code = ch.charCodeAt(0)
    if (isIdentStart(code)) {
      const start = i++
      while (i < source.length && isIdentPart(source.charCodeAt(i))) i++
      tokens.push({ kind: "ident", value: source.slice(start, i), line })
      continue
    }
    if (isDigit(code)) {
      const start = i++
      while (i < source.length && (isIdentPart(source.charCodeAt(i)) || source[i] === ".")) i++
      tokens.push({ kind: "number", value: source.slice(start, i), line })
      continue
    }
    const matchedOp = MULTI_CHAR_OPS.find((op) => source.startsWith(op, i))
    if (matchedOp !== undefined) {
      tokens.push({ kind: "punct", value: matchedOp, line })
      i += matchedOp.length
      continue
    }
    if (ch === "{") braceDepth++
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1)
    tokens.push({ kind: "punct", value: ch, line })
    i++
  }

  return tokens
}

const unquote = (literal: string): string =>
  literal.length >= 2 && (literal.startsWith('"') || literal.startsWith("'"))
    ? literal.slice(1, -1)
    : literal

/** Extracts static and dynamic module specifiers (flags non-literal dynamic imports as "<dynamic>"). */
export const extractImportSpecifiers = (source: string): ReadonlyArray<string> => {
  const tokens = lexTypeScript(source)
  const specifiers: Array<string> = []
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!
    const prev = tokens[i - 1]
    // Ignore property accesses like `foo.import` or `foo.export`
    if (prev?.kind === "punct" && prev.value === ".") continue
    if (tok.kind === "ident" && (tok.value === "import" || tok.value === "export")) {
      const next = tokens[i + 1]
      if (tok.value === "import" && next?.kind === "string") {
        specifiers.push(unquote(next.value))
        continue
      }
      if (tok.value === "import" && next?.kind === "punct" && next.value === "(") {
        const arg = tokens[i + 2]
        const close = tokens[i + 3]
        if (arg?.kind === "string" && close?.kind === "punct" && close.value === ")") {
          specifiers.push(unquote(arg.value))
        } else {
          specifiers.push("<dynamic>")
        }
        continue
      }
      // Walk forward to `from "x"` tracking brace depth so inline `type` in `import { type X, y }` never aborts.
      let depth = 0
      for (let j = i + 1; j < tokens.length; j++) {
        const cur = tokens[j]!
        if (cur.kind === "punct" && cur.value === "{") {
          depth++
          continue
        }
        if (cur.kind === "punct" && cur.value === "}") {
          depth = Math.max(0, depth - 1)
          continue
        }
        if (depth === 0 && cur.kind === "punct" && cur.value === ";") break
        if (depth === 0 && cur.kind === "ident" && cur.value === "from" && tokens[j + 1]?.kind === "string") {
          specifiers.push(unquote(tokens[j + 1]!.value))
          i = j + 1
          break
        }
        if (
          depth === 0
          && j > i + 1
          && cur.kind === "ident"
          && (cur.value === "const" || cur.value === "let" || cur.value === "function" || cur.value === "class"
            || cur.value === "interface" || cur.value === "enum" || cur.value === "import" || cur.value === "export")
        ) {
          break
        }
        // `export type Foo = ...` vs `import type { A } from "x"` — stop only if `=` appears at depth 0
        if (depth === 0 && cur.kind === "punct" && cur.value === "=") break
      }
    }
  }
  return specifiers
}

export const scanTypeScript = (source: string): { readonly loc: number; readonly tsTokens: number } => {
  const tokens = lexTypeScript(source)
  const lines = new Set<number>()
  for (const tok of tokens) lines.add(tok.line)
  return { loc: lines.size, tsTokens: tokens.length }
}

export const measureSource = (file: string, source: string): CodeMetrics => {
  const trimmed = source.trimEnd()
  const lines = trimmed === "" ? 0 : trimmed.split("\n").length
  const { loc, tsTokens } = scanTypeScript(source)
  return {
    file,
    lines,
    loc,
    bytes: Buffer.byteLength(source, "utf8"),
    tsTokens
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
