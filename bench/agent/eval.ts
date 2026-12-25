import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { countCodeTokens, countLoc, measureReferenceFiles } from "./metrics.ts"
import { type Arm, buildPrompt, type Scenario } from "./prompts.ts"

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, "..", "..")
const tmpDir = join(here, ".tmp")

interface CliOptions {
  readonly runs: number
  readonly model: string | undefined
  readonly reasoning: string
  readonly scenario: Scenario
  readonly label: string
  readonly staticOnly: boolean
}

const parseArgs = (argv: ReadonlyArray<string>): CliOptions => {
  let runs = 3
  let model: string | undefined
  let reasoning = "medium"
  let scenario: Scenario = "detailed"
  let label = "agent-eval"
  let staticOnly = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--runs" && argv[i + 1] !== undefined) runs = Number(argv[++i])
    else if (arg === "--model" && argv[i + 1] !== undefined) model = argv[++i]
    else if (arg === "--reasoning" && argv[i + 1] !== undefined) reasoning = argv[++i] ?? reasoning
    else if (arg === "--scenario" && argv[i + 1] !== undefined) {
      const value = argv[++i]
      if (value === "natural" || value === "detailed") scenario = value
    } else if (arg === "--label" && argv[i + 1] !== undefined) label = argv[++i] ?? label
    else if (arg === "--static-only") staticOnly = true
  }
  return { runs, model, reasoning, scenario, label, staticOnly }
}

interface TrialResult {
  readonly arm: Arm
  readonly run: number
  readonly durationMs: number
  readonly exitCode: number | null
  readonly inputTokens: number
  readonly cachedInputTokens: number
  readonly outputTokens: number
  readonly reasoningOutputTokens: number
  readonly totalTokens: number
  readonly loc: number
  readonly lines: number
  readonly codeTokens: number
  readonly tscErrors: number
  readonly tscOutput: ReadonlyArray<string>
  readonly testsPassed: number
  readonly testsFailed: number
  readonly testsTotal: number
  readonly failedTests: ReadonlyArray<string>
}

const extractCode = (raw: string): string => {
  const fenced = /```(?:ts|typescript)?\n([\s\S]*?)```/m.exec(raw)
  const code = (fenced?.[1] ?? raw).trim()
  return code
    .replaceAll('from "@omega-effect/form"', 'from "../../../src/index.ts"')
    .replaceAll("from '@omega-effect/form'", 'from "../../../src/index.ts"')
    .replaceAll('from "../../src/index.ts"', 'from "../../../src/index.ts"')
    .replaceAll('from "./contract.ts"', 'from "../contract.ts"')
    .replaceAll("from './contract.ts'", 'from "../contract.ts"')
}

const parseCodexStream = (jsonl: string) => {
  let inputTokens = 0
  let cachedInputTokens = 0
  let outputTokens = 0
  let reasoningOutputTokens = 0
  let lastMessage = ""
  for (const line of jsonl.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("{")) continue
    try {
      const event = JSON.parse(trimmed) as {
        readonly type?: string
        readonly item?: { readonly type?: string; readonly text?: string }
        readonly usage?: {
          readonly input_tokens?: number
          readonly cached_input_tokens?: number
          readonly output_tokens?: number
          readonly reasoning_output_tokens?: number
        }
      }
      if (event.type === "item.completed" && event.item?.type === "agent_message" && event.item.text !== undefined) {
        lastMessage = event.item.text
      }
      if (event.type === "turn.completed" && event.usage !== undefined) {
        inputTokens += event.usage.input_tokens ?? 0
        cachedInputTokens += event.usage.cached_input_tokens ?? 0
        outputTokens += event.usage.output_tokens ?? 0
        reasoningOutputTokens += event.usage.reasoning_output_tokens ?? 0
      }
    } catch {
      // Ignore non-JSON lines emitted by codex CLI.
    }
  }
  return {
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningOutputTokens,
    totalTokens: inputTokens + outputTokens,
    lastMessage
  }
}

const checkTypes = (candidatePath: string): { readonly count: number; readonly lines: ReadonlyArray<string> } => {
  const tsconfigPath = join(tmpDir, "tsconfig.eval.json")
  writeFileSync(
    tsconfigPath,
    JSON.stringify({
      extends: "../../../tsconfig.json",
      include: ["./candidate.ts"],
      exclude: []
    }, null, 2)
  )
  const result = spawnSync("pnpm", ["exec", "tsc", "--noEmit", "-p", tsconfigPath], {
    cwd: repoRoot,
    encoding: "utf8"
  })
  const combined = `${result.stdout}\n${result.stderr}`
  const errorLines = combined
    .split("\n")
    .filter((line) => line.includes("error TS") && line.includes("candidate.ts"))
  // If tsc failed without attributing to candidate.ts, still count error lines.
  const allErrors = errorLines.length > 0
    ? errorLines
    : combined.split("\n").filter((line) => line.includes("error TS"))
  if (candidatePath.length === 0) return { count: allErrors.length, lines: allErrors }
  return { count: allErrors.length, lines: allErrors.slice(0, 12) }
}

const runBrowserSuite = (): {
  readonly passed: number
  readonly failed: number
  readonly total: number
  readonly failedTests: ReadonlyArray<string>
} => {
  const testFile = join(tmpDir, "candidate.browser.test.ts")
  writeFileSync(
    testFile,
    [
      'import { BrowserHost } from "effect/ui/html"',
      'import { runSupplierContractSuite } from "../suite.ts"',
      'import * as Candidate from "./candidate.ts"',
      "",
      'runSupplierContractSuite("Candidate", (container) => BrowserHost.mountEffect(Candidate.SupplierPage, {}, container))',
      ""
    ].join("\n")
  )
  const jsonFile = join(tmpDir, "vitest-result.json")
  spawnSync(
    "pnpm",
    [
      "exec",
      "vitest",
      "run",
      "-c",
      "bench/agent/vitest.eval.config.ts",
      "--reporter=json",
      `--outputFile=${jsonFile}`
    ],
    { cwd: repoRoot, encoding: "utf8", timeout: 120_000 }
  )
  try {
    const raw = readFileSync(jsonFile, "utf8")
    const parsed = JSON.parse(raw) as {
      readonly testResults?: ReadonlyArray<{
        readonly assertionResults?: ReadonlyArray<{
          readonly title: string
          readonly status: string
        }>
      }>
    }
    const assertions = parsed.testResults?.flatMap((file) => file.assertionResults ?? []) ?? []
    if (assertions.length === 0) {
      return { passed: 0, failed: 12, total: 12, failedTests: ["Module failed to load or mount in browser"] }
    }
    const passed = assertions.filter((a) => a.status === "passed").length
    const failedTests = assertions.filter((a) => a.status !== "passed").map((a) => a.title)
    return { passed, failed: assertions.length - passed, total: assertions.length, failedTests }
  } catch {
    return { passed: 0, failed: 12, total: 12, failedTests: ["Vitest runner failed before producing results"] }
  }
}

const runTrial = (
  arm: Arm,
  run: number,
  prompt: string,
  model: string | undefined,
  reasoning: string
): TrialResult => {
  const sandbox = mkdtempSync(join(tmpdir(), `omegaform-eval-${arm}-${run}-`))
  const outFile = join(sandbox, "output.txt")
  cpSync(join(here, "contract.ts"), join(sandbox, "contract.ts"))

  const args = [
    "exec",
    "--ephemeral",
    "--json",
    "--skip-git-repo-check",
    "-s",
    "read-only",
    "-c",
    `model_reasoning_effort="${reasoning}"`,
    "-C",
    sandbox,
    "-o",
    outFile,
    ...(model !== undefined ? ["-m", model] : []),
    prompt
  ]

  const started = performance.now()
  const exec = spawnSync("codex", args, {
    encoding: "utf8",
    timeout: 240_000,
    maxBuffer: 16 * 1024 * 1024
  })
  const durationMs = Math.round(performance.now() - started)

  const stream = parseCodexStream(exec.stdout ?? "")
  let rawOutput = ""
  try {
    rawOutput = readFileSync(outFile, "utf8")
  } catch {
    rawOutput = stream.lastMessage
  }
  if (rawOutput.trim() === "") rawOutput = stream.lastMessage
  rmSync(sandbox, { recursive: true, force: true })

  const code = extractCode(rawOutput)
  mkdirSync(tmpDir, { recursive: true })
  const candidatePath = join(tmpDir, "candidate.ts")
  writeFileSync(candidatePath, `${code}\n`)

  const tsc = checkTypes(candidatePath)
  const suite = runBrowserSuite()
  const lines = code === "" ? 0 : code.split("\n").length

  return {
    arm,
    run,
    durationMs,
    exitCode: exec.status,
    inputTokens: stream.inputTokens,
    cachedInputTokens: stream.cachedInputTokens,
    outputTokens: stream.outputTokens,
    reasoningOutputTokens: stream.reasoningOutputTokens,
    totalTokens: stream.totalTokens,
    loc: countLoc(code),
    lines,
    codeTokens: countCodeTokens(code),
    tscErrors: tsc.count,
    tscOutput: tsc.lines,
    testsPassed: suite.passed,
    testsFailed: suite.failed,
    testsTotal: suite.total,
    failedTests: suite.failedTests
  }
}

const median = (values: ReadonlyArray<number>): number => {
  if (values.length === 0) return 0
  const sorted = values.toSorted((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2)
}

const summarizeArm = (trials: ReadonlyArray<TrialResult>) => ({
  runs: trials.length,
  medianInputTokens: median(trials.map((t) => t.inputTokens)),
  medianOutputTokens: median(trials.map((t) => t.outputTokens)),
  medianReasoningOutputTokens: median(trials.map((t) => t.reasoningOutputTokens)),
  medianTotalTokens: median(trials.map((t) => t.totalTokens)),
  medianLoc: median(trials.map((t) => t.loc)),
  medianCodeTokens: median(trials.map((t) => t.codeTokens)),
  medianTscErrors: median(trials.map((t) => t.tscErrors)),
  totalTscErrors: trials.reduce((acc, t) => acc + t.tscErrors, 0),
  medianTestsPassed: median(trials.map((t) => t.testsPassed)),
  medianTestsFailed: median(trials.map((t) => t.testsFailed)),
  fullPassRuns: trials.filter((t) => t.tscErrors === 0 && t.testsPassed === t.testsTotal).length,
  medianDurationMs: median(trials.map((t) => t.durationMs))
})

const options = parseArgs(process.argv.slice(2))
const reference = measureReferenceFiles()
const contractSource = readFileSync(join(here, "contract.ts"), "utf8")

const trials: Array<TrialResult> = []
let codexVersion = "skipped"

try {
  if (!options.staticOnly) {
    codexVersion = execFileSync("codex", ["--version"], { encoding: "utf8" }).trim()
    for (const arm of ["manual", "omegaform"] as const) {
      const prompt = buildPrompt(arm, contractSource, options.scenario)
      for (let run = 1; run <= options.runs; run++) {
        process.stderr.write(`Running ${arm} trial ${run}/${options.runs}...\n`)
        const result = runTrial(arm, run, prompt, options.model, options.reasoning)
        trials.push(result)
        process.stderr.write(
          `  -> loc=${result.loc} out_tokens=${result.outputTokens} tsc_err=${result.tscErrors} tests=${result.testsPassed}/${result.testsTotal} (${result.durationMs}ms)\n`
        )
      }
    }
  }
} finally {
  rmSync(tmpDir, { recursive: true, force: true })
}

const date = new Date().toISOString()
const output = {
  label: options.label,
  date,
  codex: codexVersion,
  model: options.model ?? "default",
  reasoning: options.reasoning,
  scenario: options.scenario,
  runsPerArm: options.staticOnly ? 0 : options.runs,
  reference,
  summary: options.staticOnly
    ? undefined
    : {
        manual: summarizeArm(trials.filter((t) => t.arm === "manual")),
        omegaform: summarizeArm(trials.filter((t) => t.arm === "omegaform"))
      },
  trials
}

const resultsDir = join(here, "..", "results")
mkdirSync(resultsDir, { recursive: true })
const outPath = join(resultsDir, `${date.slice(0, 10)}-${options.label}.json`)
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`)
process.stdout.write(`${JSON.stringify({ reference, summary: output.summary, file: outPath }, null, 2)}\n`)
