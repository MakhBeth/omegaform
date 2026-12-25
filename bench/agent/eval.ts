import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  CORE_TEST_COUNT,
  EXPECTED_TEST_COUNT,
  extractImportSpecifiers,
  measureReferenceFiles,
  measureSource,
  UX_TEST_COUNT
} from "./metrics.ts"
import { type Arm, buildPrompt, type Scenario } from "./prompts.ts"

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, "..", "..")
const tmpRoot = join(here, ".tmp")
const resultsDir = join(here, "..", "results")
const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/
const EFFORTS = new Set(["low", "medium", "high", "xhigh"])
const ALLOWED_COMMON_IMPORTS = new Set(["effect", "effect/ui", "effect/ui/html", "effect/ui/kit", "./contract.ts"])

interface CliOptions {
  readonly runs: number
  readonly model: string | undefined
  readonly effort: string
  readonly scenario: Scenario
  readonly label: string
  readonly staticOnly: boolean
  readonly replay: string | undefined
  readonly update: boolean
  readonly overwrite: boolean
}

const die = (message: string): never => {
  process.stderr.write(`Error: ${message}\n`)
  process.exit(1)
}

const parseArgs = (argv: ReadonlyArray<string>): CliOptions => {
  let runs = 3
  let model: string | undefined
  let effort = "medium"
  let scenario: Scenario = "detailed"
  let label = "agent-eval"
  let staticOnly = false
  let replay: string | undefined
  let update = false
  let overwrite = false

  // Accept a leading `--` forwarded by `pnpm bench:agent -- ...`.
  const args = argv[0] === "--" ? argv.slice(1) : argv

  const nextValue = (index: number, flag: string): string => {
    const value = args[index]
    if (value === undefined || value.startsWith("-")) return die(`Missing value for ${flag}`)
    return value
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === "--runs") {
      const parsed = Number(nextValue(++i, "--runs"))
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) die("--runs must be an integer between 1 and 20")
      runs = parsed
    } else if (arg === "--model") {
      model = nextValue(++i, "--model")
    } else if (arg === "--effort") {
      const value = nextValue(++i, "--effort")
      if (!EFFORTS.has(value)) die(`--effort must be one of: ${[...EFFORTS].join(", ")}`)
      effort = value
    } else if (arg === "--scenario") {
      const value = nextValue(++i, "--scenario")
      if (value !== "natural" && value !== "detailed") return die("--scenario must be 'natural' or 'detailed'")
      scenario = value
    } else if (arg === "--label") {
      const value = nextValue(++i, "--label")
      if (!LABEL_RE.test(value)) die("--label must match /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/")
      label = value
    } else if (arg === "--static-only") {
      staticOnly = true
    } else if (arg === "--replay") {
      replay = resolve(nextValue(++i, "--replay"))
    } else if (arg === "--update") {
      update = true
    } else if (arg === "--overwrite") {
      overwrite = true
    } else {
      die(`Unknown argument: ${arg}`)
    }
  }
  return { runs, model, effort, scenario, label, staticOnly, replay, update, overwrite }
}

interface FailedAssertion {
  readonly title: string
  readonly category: "core" | "ux" | "other"
  readonly message: string
}

interface TrialResult {
  readonly arm: Arm
  readonly run: number
  readonly orderIndex: number
  readonly candidateFile: string
  readonly candidateSha256: string
  readonly durationMs: number
  readonly exitCode: number | null
  readonly genInfraError: string | null
  readonly verifyInfraError: string | null
  readonly infraError: string | null
  readonly armValid: boolean
  readonly armViolations: ReadonlyArray<string>
  readonly inputTokens: number
  readonly cachedInputTokens: number
  readonly outputTokens: number
  readonly reasoningOutputTokens: number
  readonly totalTokens: number
  readonly loc: number
  readonly lines: number
  readonly tsTokens: number
  readonly tscExitCode: number | null
  readonly tscErrors: number
  readonly tscOutput: ReadonlyArray<string>
  readonly vitestExitCode: number | null
  readonly vitestSuccess: boolean
  readonly testsPassed: number
  readonly testsFailed: number
  readonly testsTotal: number
  readonly corePassed: number
  readonly coreTotal: number
  readonly uxPassed: number
  readonly uxTotal: number
  readonly failedTests: ReadonlyArray<FailedAssertion>
  readonly fullPass: boolean
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

const harnessHashes = () => {
  const files = ["contract.ts", "harness.ts", "suite.ts", "prompts.ts", "metrics.ts", "eval.ts"] as const
  return Object.fromEntries(files.map((file) => [file, sha256(readFileSync(join(here, file), "utf8"))]))
}

const gitProvenance = () => {
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim()
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: repoRoot, encoding: "utf8" }).trim().length > 0
  return { commit, dirty }
}

const resolveModel = (requested: string | undefined): string => {
  if (requested !== undefined) return requested
  const doctor = spawnSync("codex", ["doctor", "--json"], { encoding: "utf8" })
  if (doctor.status === 0) {
    try {
      const parsed = JSON.parse(doctor.stdout) as { readonly config?: { readonly model?: string } }
      if (typeof parsed.config?.model === "string" && parsed.config.model.length > 0) return parsed.config.model
    } catch {
      // Fallback to line parsing below.
    }
  }
  const plain = spawnSync("codex", ["doctor"], { encoding: "utf8" })
  const match = /^\s*model\s+([^\s·]+)/m.exec(plain.stdout ?? "")
  if (match?.[1] !== undefined) return match[1]
  return die("Could not determine active Codex model; pass --model <id> explicitly")
}

const extractCode = (raw: string): string => {
  const fenced = /```(?:ts|typescript)?\r?\n([\s\S]*?)```/m.exec(raw)
  return (fenced?.[1] ?? raw).trim()
}

const inspectImports = (
  arm: Arm,
  source: string
): { readonly valid: boolean; readonly violations: ReadonlyArray<string> } => {
  const specifiers = extractImportSpecifiers(source)
  const violations: Array<string> = []
  const allowed = arm === "omegaform"
    ? new Set([...ALLOWED_COMMON_IMPORTS, "@omega-effect/form"])
    : ALLOWED_COMMON_IMPORTS

  for (const spec of specifiers) {
    if (!allowed.has(spec)) violations.push(`Disallowed import "${spec}" for arm "${arm}"`)
  }
  if (arm === "omegaform" && !specifiers.includes("@omega-effect/form")) {
    violations.push('OmegaForm arm must import "@omega-effect/form"')
  }
  if (arm === "manual" && specifiers.includes("@omega-effect/form")) {
    violations.push('Manual arm must not import "@omega-effect/form"')
  }
  return { valid: violations.length === 0, violations }
}

/** Groups multiline TypeScript diagnostics (indented continuation lines attached to each `error TS` line). */
const parseTscDiagnostics = (output: string): ReadonlyArray<string> => {
  const diagnostics: Array<string> = []
  let current: Array<string> | null = null
  for (const line of output.split("\n")) {
    if (line.includes("error TS")) {
      if (current !== null) diagnostics.push(current.join("\n"))
      current = [line.trimEnd()]
    } else if (current !== null && /^\s+\S/.test(line)) {
      current.push(line.trimEnd())
    } else if (current !== null) {
      diagnostics.push(current.join("\n"))
      current = null
    }
  }
  if (current !== null) diagnostics.push(current.join("\n"))
  return diagnostics
}

const parseCodexStream = (jsonl: string) => {
  let inputTokens = 0
  let cachedInputTokens = 0
  let outputTokens = 0
  let reasoningOutputTokens = 0
  let sawCompletion = false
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
        sawCompletion = true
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
    sawCompletion,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningOutputTokens,
    totalTokens: inputTokens + outputTokens,
    lastMessage
  }
}

const computeFullPass = (fields: {
  readonly exitCode: number | null
  readonly genInfraError: string | null
  readonly verifyInfraError: string | null
  readonly armValid: boolean
  readonly tscExitCode: number | null
  readonly tscErrors: number
  readonly vitestExitCode: number | null
  readonly vitestSuccess: boolean
  readonly testsPassed: number
  readonly testsFailed: number
  readonly corePassed: number
  readonly uxPassed: number
}): boolean =>
  fields.exitCode === 0
  && fields.genInfraError === null
  && fields.verifyInfraError === null
  && fields.armValid
  && fields.tscExitCode === 0
  && fields.tscErrors === 0
  && fields.vitestExitCode === 0
  && fields.vitestSuccess
  && fields.testsPassed === EXPECTED_TEST_COUNT
  && fields.testsFailed === 0
  && fields.corePassed === CORE_TEST_COUNT
  && fields.uxPassed === UX_TEST_COUNT

const evaluateCandidate = (
  invocationDir: string,
  arm: Arm,
  run: number,
  code: string
) => {
  const metrics = measureSource("candidate.ts", code)
  const importCheck = inspectImports(arm, code)

  // Enforce arm imports BEFORE executing candidate code in TypeScript or Chromium.
  if (!importCheck.valid) {
    return {
      verifyInfraError: null,
      armValid: false,
      armViolations: importCheck.violations,
      loc: metrics.loc,
      lines: metrics.lines,
      tsTokens: metrics.tsTokens,
      tscExitCode: null,
      tscErrors: 0,
      tscOutput: [] as ReadonlyArray<string>,
      vitestExitCode: null,
      vitestSuccess: false,
      testsPassed: 0,
      testsFailed: EXPECTED_TEST_COUNT,
      testsTotal: EXPECTED_TEST_COUNT,
      corePassed: 0,
      coreTotal: CORE_TEST_COUNT,
      uxPassed: 0,
      uxTotal: UX_TEST_COUNT,
      failedTests: [{
        title: "Arm import policy",
        category: "other" as const,
        message: importCheck.violations.join("; ")
      }]
    }
  }

  const trialDir = mkdtempSync(join(invocationDir, `${arm}-r${run}-`))
  try {
    const contractText = readFileSync(join(here, "contract.ts"), "utf8")
      .replace('from "../../src/index.ts"', 'from "@omega-effect/form"')
    writeFileSync(join(trialDir, "contract.ts"), contractText)
    writeFileSync(join(trialDir, "candidate.ts"), `${code.trimEnd()}\n`)

    const suiteRel = relative(trialDir, join(here, "suite.ts")).replaceAll("\\", "/")
    const testPath = join(trialDir, "candidate.browser.test.ts")
    writeFileSync(
      testPath,
      [
        'import { BrowserHost } from "effect/ui/html"',
        `import { runSupplierContractSuite } from "${suiteRel}"`,
        'import * as Candidate from "./candidate.ts"',
        "",
        'runSupplierContractSuite("Candidate", (container) => BrowserHost.mountEffect(Candidate.SupplierPage, {}, container))',
        ""
      ].join("\n")
    )

    const tsconfigPath = join(trialDir, "tsconfig.eval.json")
    const baseRel = relative(trialDir, join(repoRoot, "tsconfig.json")).replaceAll("\\", "/")
    const omegaRel = relative(trialDir, join(repoRoot, "src/index.ts")).replaceAll("\\", "/")
    writeFileSync(
      tsconfigPath,
      JSON.stringify({
        extends: baseRel,
        compilerOptions: {
          paths: { "@omega-effect/form": [omegaRel] }
        },
        include: ["./candidate.ts", "./candidate.browser.test.ts"],
        exclude: []
      }, null, 2)
    )

    const tscRes = spawnSync("pnpm", ["exec", "tsc", "--noEmit", "-p", tsconfigPath], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 60_000
    })
    const tscCombined = `${tscRes.stdout ?? ""}\n${tscRes.stderr ?? ""}`
    const parsedDiags = parseTscDiagnostics(tscCombined)
    const candidateDiags = parsedDiags.filter((diag) =>
      diag.includes("candidate.ts") || diag.includes("candidate.browser.test.ts")
    )
    const allDiagnostics = candidateDiags.length > 0 ? candidateDiags : parsedDiags
    const tscInfraError = tscRes.error !== undefined
      ? `tsc failed to run: ${tscRes.error.message}`
      : tscRes.status !== 0 && allDiagnostics.length === 0
        ? `tsc exited with code ${String(tscRes.status)} without TS diagnostics`
        : null
    const tscErrors = tscRes.status === 0 ? 0 : Math.max(allDiagnostics.length, 1)

    const reportPath = join(trialDir, "vitest-report.json")
    rmSync(reportPath, { force: true })
    const testRelFromRoot = relative(repoRoot, testPath).replaceAll("\\", "/")
    const vitestRes = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "-c",
        "bench/agent/vitest.eval.config.ts",
        "--reporter=json",
        `--outputFile=${reportPath}`
      ],
      {
        cwd: repoRoot,
        env: { ...process.env, BENCH_EVAL_TEST: testRelFromRoot },
        encoding: "utf8",
        timeout: 120_000
      }
    )

    let browserInfraError: string | null = null
    if (vitestRes.error !== undefined) browserInfraError = `vitest failed to start: ${vitestRes.error.message}`
    else if (vitestRes.signal !== null) browserInfraError = `vitest terminated by signal ${vitestRes.signal}`
    else if (!existsSync(reportPath)) browserInfraError = "vitest produced no JSON report"

    let passed = 0
    let corePassed = 0
    let coreSeen = 0
    let uxPassed = 0
    let uxSeen = 0
    let vitestSuccess = false
    const failedTests: Array<FailedAssertion> = []
    let assertionsTotal = 0

    if (browserInfraError === null) {
      try {
        const parsed = JSON.parse(readFileSync(reportPath, "utf8")) as {
          readonly success?: boolean
          readonly testResults?: ReadonlyArray<{
            readonly status?: string
            readonly message?: string
            readonly assertionResults?: ReadonlyArray<{
              readonly title: string
              readonly status: string
              readonly failureMessages?: ReadonlyArray<string>
            }>
          }>
        }
        vitestSuccess = parsed.success === true
        const assertions = parsed.testResults?.flatMap((file) => file.assertionResults ?? []) ?? []
        assertionsTotal = assertions.length
        for (const assertion of assertions) {
          const category = assertion.title.includes("[core]")
            ? "core"
            : assertion.title.includes("[ux]")
              ? "ux"
              : "other"
          if (category === "core") coreSeen++
          else if (category === "ux") uxSeen++
          if (assertion.status === "passed") {
            passed++
            if (category === "core") corePassed++
            if (category === "ux") uxPassed++
          } else {
            failedTests.push({
              title: assertion.title,
              category,
              message: (assertion.failureMessages?.[0] ?? "Assertion failed").split("\n").slice(0, 4).join(" | ")
            })
          }
        }
        if (assertionsTotal !== EXPECTED_TEST_COUNT || coreSeen !== CORE_TEST_COUNT || uxSeen !== UX_TEST_COUNT) {
          const loadError = parsed.testResults?.map((f) => f.message ?? "").filter((m) => m.length > 0).join("; ")
          failedTests.push({
            title: "Module load/execution",
            category: "other",
            message: loadError
              || `Expected ${EXPECTED_TEST_COUNT} assertions (${CORE_TEST_COUNT} core, ${UX_TEST_COUNT} ux), got ${assertionsTotal} (${coreSeen} core, ${uxSeen} ux)`
          })
        } else if (passed === EXPECTED_TEST_COUNT && (vitestRes.status !== 0 || !vitestSuccess)) {
          browserInfraError = `vitest reported ${passed}/${EXPECTED_TEST_COUNT} passed but exited with status=${String(vitestRes.status)}, success=${String(vitestSuccess)}`
        }
      } catch (err) {
        browserInfraError = `Could not parse Vitest JSON report: ${String(err)}`
      }
    }

    const verifyInfraError = tscInfraError ?? browserInfraError
    const testsFailed = EXPECTED_TEST_COUNT - passed

    return {
      verifyInfraError,
      armValid: true,
      armViolations: [] as ReadonlyArray<string>,
      loc: metrics.loc,
      lines: metrics.lines,
      tsTokens: metrics.tsTokens,
      tscExitCode: tscRes.status,
      tscErrors,
      tscOutput: allDiagnostics.slice(0, 12),
      vitestExitCode: vitestRes.status,
      vitestSuccess,
      testsPassed: passed,
      testsFailed,
      testsTotal: EXPECTED_TEST_COUNT,
      corePassed,
      coreTotal: CORE_TEST_COUNT,
      uxPassed,
      uxTotal: UX_TEST_COUNT,
      failedTests
    }
  } finally {
    rmSync(trialDir, { recursive: true, force: true })
  }
}

const runTrial = (
  invocationDir: string,
  candidatesDir: string,
  arm: Arm,
  run: number,
  orderIndex: number,
  prompt: string,
  model: string,
  effort: string
): TrialResult => {
  const sandbox = mkdtempSync(join(tmpdir(), `omegaform-gen-${arm}-${run}-`))
  let rawOutput = ""
  let durationMs = 0
  let exitCode: number | null = null
  let genInfraError: string | null = null
  let stream = {
    sawCompletion: false,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    reasoningOutputTokens: 0,
    totalTokens: 0,
    lastMessage: ""
  }

  try {
    const outFile = join(sandbox, "output.txt")
    cpSync(join(here, "contract.ts"), join(sandbox, "contract.ts"))

    const args = [
      "exec",
      "--ephemeral",
      "--json",
      "--skip-git-repo-check",
      "-s",
      "read-only",
      "-m",
      model,
      "--effort",
      effort,
      "-C",
      sandbox,
      "-o",
      outFile,
      prompt
    ]

    const started = performance.now()
    const exec = spawnSync("codex", args, {
      encoding: "utf8",
      timeout: 240_000,
      maxBuffer: 16 * 1024 * 1024
    })
    durationMs = Math.round(performance.now() - started)
    exitCode = exec.status
    stream = parseCodexStream(exec.stdout ?? "")

    if (exec.error !== undefined) genInfraError = `codex spawn error: ${exec.error.message}`
    else if (exec.signal !== null) genInfraError = `codex terminated by signal ${exec.signal}`
    else if (exec.status !== 0) genInfraError = `codex exited with status ${String(exec.status)}`
    else if (!stream.sawCompletion) genInfraError = "codex stream missing turn.completed usage event"

    try {
      rawOutput = readFileSync(outFile, "utf8")
    } catch {
      rawOutput = stream.lastMessage
    }
    if (rawOutput.trim() === "") rawOutput = stream.lastMessage
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }

  const code = extractCode(rawOutput)
  if (genInfraError === null && code.length === 0) genInfraError = "codex produced empty candidate output"

  mkdirSync(candidatesDir, { recursive: true })
  const candidateRel = relative(repoRoot, join(candidatesDir, `${arm}-run${run}.ts`)).replaceAll("\\", "/")
  const normalizedCode = `${code.trimEnd()}\n`
  writeFileSync(join(repoRoot, candidateRel), normalizedCode)

  const evaluated = evaluateCandidate(invocationDir, arm, run, normalizedCode)
  const infraError = genInfraError ?? evaluated.verifyInfraError
  const fullPass = computeFullPass({
    exitCode,
    genInfraError,
    verifyInfraError: evaluated.verifyInfraError,
    armValid: evaluated.armValid,
    tscExitCode: evaluated.tscExitCode,
    tscErrors: evaluated.tscErrors,
    vitestExitCode: evaluated.vitestExitCode,
    vitestSuccess: evaluated.vitestSuccess,
    testsPassed: evaluated.testsPassed,
    testsFailed: evaluated.testsFailed,
    corePassed: evaluated.corePassed,
    uxPassed: evaluated.uxPassed
  })

  return {
    arm,
    run,
    orderIndex,
    candidateFile: candidateRel,
    candidateSha256: sha256(normalizedCode),
    durationMs,
    exitCode,
    genInfraError,
    verifyInfraError: evaluated.verifyInfraError,
    infraError,
    armValid: evaluated.armValid,
    armViolations: evaluated.armViolations,
    inputTokens: stream.inputTokens,
    cachedInputTokens: stream.cachedInputTokens,
    outputTokens: stream.outputTokens,
    reasoningOutputTokens: stream.reasoningOutputTokens,
    totalTokens: stream.totalTokens,
    loc: evaluated.loc,
    lines: evaluated.lines,
    tsTokens: evaluated.tsTokens,
    tscExitCode: evaluated.tscExitCode,
    tscErrors: evaluated.tscErrors,
    tscOutput: evaluated.tscOutput,
    vitestExitCode: evaluated.vitestExitCode,
    vitestSuccess: evaluated.vitestSuccess,
    testsPassed: evaluated.testsPassed,
    testsFailed: evaluated.testsFailed,
    testsTotal: evaluated.testsTotal,
    corePassed: evaluated.corePassed,
    coreTotal: evaluated.coreTotal,
    uxPassed: evaluated.uxPassed,
    uxTotal: evaluated.uxTotal,
    failedTests: evaluated.failedTests,
    fullPass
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

const range = (values: ReadonlyArray<number>): readonly [number, number] =>
  values.length === 0 ? [0, 0] : [Math.min(...values), Math.max(...values)]

const summarizeArm = (trials: ReadonlyArray<TrialResult>) => {
  const noInfra = trials.filter((t) => t.infraError === null)
  const valid = noInfra.filter((t) => t.armValid)
  return {
    runs: trials.length,
    validRuns: valid.length,
    infraErrors: trials.length - noInfra.length,
    armViolations: noInfra.length - valid.length,
    medianInputTokens: median(valid.map((t) => t.inputTokens)),
    medianCachedInputTokens: median(valid.map((t) => t.cachedInputTokens)),
    medianOutputTokens: median(valid.map((t) => t.outputTokens)),
    outputTokensRange: range(valid.map((t) => t.outputTokens)),
    medianReasoningOutputTokens: median(valid.map((t) => t.reasoningOutputTokens)),
    medianTotalTokens: median(valid.map((t) => t.totalTokens)),
    medianLoc: median(valid.map((t) => t.loc)),
    locRange: range(valid.map((t) => t.loc)),
    medianTsTokens: median(valid.map((t) => t.tsTokens)),
    medianTscErrors: median(valid.map((t) => t.tscErrors)),
    totalTscErrors: valid.reduce((acc, t) => acc + t.tscErrors, 0),
    medianCorePassed: median(valid.map((t) => t.corePassed)),
    medianUxPassed: median(valid.map((t) => t.uxPassed)),
    medianTestsPassed: median(valid.map((t) => t.testsPassed)),
    medianTestsFailed: median(valid.map((t) => t.testsFailed)),
    fullPassRuns: valid.filter((t) => t.fullPass).length,
    medianDurationMs: median(valid.map((t) => t.durationMs)),
    durationMsRange: range(valid.map((t) => t.durationMs))
  }
}

const sameTitles = (a: ReadonlyArray<FailedAssertion>, b: ReadonlyArray<FailedAssertion>): boolean =>
  a.length === b.length && a.every((item, i) => item.title === b[i]?.title)

const replayResults = (jsonPath: string, update: boolean) => {
  const saved = JSON.parse(readFileSync(jsonPath, "utf8")) as Record<string, unknown> & {
    readonly trials: ReadonlyArray<TrialResult>
  }
  mkdirSync(tmpRoot, { recursive: true })
  const invocationDir = mkdtempSync(join(tmpRoot, "replay-"))
  const updatedTrials: Array<TrialResult> = []
  const replayed: Array<{
    readonly arm: Arm
    readonly run: number
    readonly recorded: {
      readonly tscErrors: number
      readonly corePassed: number
      readonly uxPassed: number
      readonly fullPass: boolean
      readonly infraError: string | null
    }
    readonly replayed: {
      readonly tscErrors: number
      readonly corePassed: number
      readonly uxPassed: number
      readonly fullPass: boolean
      readonly armValid: boolean
      readonly infraError: string | null
    }
    readonly match: boolean
  }> = []
  try {
    for (const trial of saved.trials) {
      const code = readFileSync(join(repoRoot, trial.candidateFile), "utf8")
      const check = evaluateCandidate(invocationDir, trial.arm, trial.run, code)
      // Preserve generation-time failure status: replay can never turn a failed generation into a pass.
      const genInfraError = trial.genInfraError ?? (trial.exitCode !== 0 ? `codex exited with status ${String(trial.exitCode)}` : null)
      const infraError = genInfraError ?? check.verifyInfraError
      const fullPass = computeFullPass({
        exitCode: trial.exitCode,
        genInfraError,
        verifyInfraError: check.verifyInfraError,
        armValid: check.armValid,
        tscExitCode: check.tscExitCode,
        tscErrors: check.tscErrors,
        vitestExitCode: check.vitestExitCode,
        vitestSuccess: check.vitestSuccess,
        testsPassed: check.testsPassed,
        testsFailed: check.testsFailed,
        corePassed: check.corePassed,
        uxPassed: check.uxPassed
      })
      updatedTrials.push({
        ...trial,
        candidateSha256: sha256(code),
        genInfraError,
        verifyInfraError: check.verifyInfraError,
        infraError,
        armValid: check.armValid,
        armViolations: check.armViolations,
        loc: check.loc,
        lines: check.lines,
        tsTokens: check.tsTokens,
        tscExitCode: check.tscExitCode,
        tscErrors: check.tscErrors,
        tscOutput: check.tscOutput,
        vitestExitCode: check.vitestExitCode,
        vitestSuccess: check.vitestSuccess,
        testsPassed: check.testsPassed,
        testsFailed: check.testsFailed,
        testsTotal: check.testsTotal,
        corePassed: check.corePassed,
        coreTotal: check.coreTotal,
        uxPassed: check.uxPassed,
        uxTotal: check.uxTotal,
        failedTests: check.failedTests,
        fullPass
      })
      const match = check.tscErrors === trial.tscErrors
        && check.corePassed === trial.corePassed
        && check.uxPassed === trial.uxPassed
        && check.testsPassed === trial.testsPassed
        && check.armValid === trial.armValid
        && infraError === trial.infraError
        && fullPass === trial.fullPass
        && sameTitles(check.failedTests, trial.failedTests)
      replayed.push({
        arm: trial.arm,
        run: trial.run,
        recorded: {
          tscErrors: trial.tscErrors,
          corePassed: trial.corePassed,
          uxPassed: trial.uxPassed,
          fullPass: trial.fullPass,
          infraError: trial.infraError
        },
        replayed: {
          tscErrors: check.tscErrors,
          corePassed: check.corePassed,
          uxPassed: check.uxPassed,
          fullPass,
          armValid: check.armValid,
          infraError
        },
        match
      })
    }
  } finally {
    rmSync(invocationDir, { recursive: true, force: true })
  }
  if (update) {
    const prov = gitProvenance()
    const next = {
      ...saved,
      verifiedAtCommit: prov.commit,
      verifiedDirty: prov.dirty,
      harnessHashes: harnessHashes(),
      reference: measureReferenceFiles(),
      summary: {
        manual: summarizeArm(updatedTrials.filter((t) => t.arm === "manual")),
        omegaform: summarizeArm(updatedTrials.filter((t) => t.arm === "omegaform"))
      },
      trials: updatedTrials
    }
    writeFileSync(jsonPath, `${JSON.stringify(next, null, 2)}\n`)
  }
  process.stdout.write(`${JSON.stringify(replayed, null, 2)}\n`)
  if (!update && replayed.some((item) => !item.match)) process.exit(1)
}

const options = parseArgs(process.argv.slice(2))

if (options.replay !== undefined) {
  replayResults(options.replay, options.update)
  process.exit(0)
}

const reference = measureReferenceFiles()
const contractSource = readFileSync(join(here, "contract.ts"), "utf8")
const effectVersion = (JSON.parse(readFileSync(join(repoRoot, "node_modules/effect/package.json"), "utf8")) as { readonly version: string }).version
const prov = gitProvenance()
const date = new Date().toISOString()
const datePrefix = date.slice(0, 10)

mkdirSync(resultsDir, { recursive: true })
const outPath = join(resultsDir, `${datePrefix}-${options.label}.json`)
if (!options.overwrite && existsSync(outPath)) {
  die(`Output file already exists: ${outPath} (pass --overwrite or choose a new --label)`)
}
const candidatesDir = join(resultsDir, `${datePrefix}-${options.label}.candidates`)

if (options.staticOnly) {
  const output = {
    label: options.label,
    date,
    commit: prov.commit,
    dirty: prov.dirty,
    effectVersion,
    nodeVersion: process.version,
    harnessHashes: harnessHashes(),
    reference
  }
  writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`)
  process.stdout.write(`${JSON.stringify({ reference, file: outPath }, null, 2)}\n`)
  process.exit(0)
}

const model = resolveModel(options.model)
const codexVersion = execFileSync("codex", ["--version"], { encoding: "utf8" }).trim()
const manualPrompt = buildPrompt("manual", contractSource, options.scenario)
const omegaPrompt = buildPrompt("omegaform", contractSource, options.scenario)

// Interleave arms (manual, omegaform, manual, omegaform, ...) to avoid fixed-order bias.
const schedule: Array<{ readonly arm: Arm; readonly run: number }> = []
for (let run = 1; run <= options.runs; run++) {
  schedule.push({ arm: "manual", run })
  schedule.push({ arm: "omegaform", run })
}

mkdirSync(tmpRoot, { recursive: true })
const invocationDir = mkdtempSync(join(tmpRoot, "run-"))
const trials: Array<TrialResult> = []

try {
  for (let i = 0; i < schedule.length; i++) {
    const step = schedule[i]!
    const prompt = step.arm === "manual" ? manualPrompt : omegaPrompt
    process.stderr.write(`[${i + 1}/${schedule.length}] ${step.arm} run ${step.run}/${options.runs} (model=${model}, effort=${options.effort})...\n`)
    const result = runTrial(invocationDir, candidatesDir, step.arm, step.run, i + 1, prompt, model, options.effort)
    trials.push(result)
    process.stderr.write(
      `  -> loc=${result.loc} out=${result.outputTokens} tsc=${result.tscErrors} core=${result.corePassed}/${result.coreTotal} ux=${result.uxPassed}/${result.uxTotal} fullPass=${String(result.fullPass)} infra=${String(result.infraError)} (${result.durationMs}ms)\n`
    )
  }
} finally {
  rmSync(invocationDir, { recursive: true, force: true })
}

const output = {
  label: options.label,
  date,
  commit: prov.commit,
  dirty: prov.dirty,
  verifiedAtCommit: prov.commit,
  verifiedDirty: prov.dirty,
  effectVersion,
  nodeVersion: process.version,
  codexVersion,
  model,
  effort: options.effort,
  scenario: options.scenario,
  runsPerArm: options.runs,
  order: "interleaved",
  harnessHashes: harnessHashes(),
  prompts: {
    manualSha256: sha256(manualPrompt),
    omegaformSha256: sha256(omegaPrompt)
  },
  reference,
  summary: {
    manual: summarizeArm(trials.filter((t) => t.arm === "manual")),
    omegaform: summarizeArm(trials.filter((t) => t.arm === "omegaform"))
  },
  trials
}

writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`)
process.stdout.write(`${JSON.stringify({ reference, summary: output.summary, file: outPath }, null, 2)}\n`)
