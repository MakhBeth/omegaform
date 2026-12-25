import { createHash } from "node:crypto"
import { CORE_TEST_COUNT, EXPECTED_TEST_COUNT, UX_TEST_COUNT } from "./metrics.ts"

export interface FailedAssertion {
  readonly title: string
  readonly category: "core" | "ux" | "other"
  readonly message: string
}

export interface ParsedVitestReport {
  readonly vitestSuccess: boolean
  readonly observedTotal: number
  readonly observedCore: number
  readonly observedUx: number
  readonly testsPassed: number
  readonly testsFailed: number
  readonly corePassed: number
  readonly uxPassed: number
  readonly failedTests: ReadonlyArray<FailedAssertion>
  readonly runnerInfraError: string | null
}

export interface FullPassInput {
  readonly exitCode: number | null
  readonly genInfraError: string | null
  readonly verifyInfraError: string | null
  readonly armValid: boolean
  readonly tscExitCode: number | null
  readonly tscErrors: number
  readonly vitestExitCode: number | null
  readonly vitestSuccess: boolean
  readonly observedTotal: number
  readonly observedCore: number
  readonly observedUx: number
  readonly testsPassed: number
  readonly testsFailed: number
  readonly corePassed: number
  readonly uxPassed: number
  readonly failedTestsCount: number
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

export const assertCandidateIntegrity = (
  candidateFile: string,
  expectedSha256: string | undefined,
  source: string
): string => {
  if (typeof expectedSha256 !== "string" || expectedSha256.length === 0) {
    throw new Error(`Missing recorded candidateSha256 for ${candidateFile}`)
  }
  const actual = sha256(source)
  if (actual !== expectedSha256) {
    throw new Error(`Candidate integrity mismatch for ${candidateFile}: expected ${expectedSha256}, got ${actual}`)
  }
  return actual
}

export const computeFullPass = (fields: FullPassInput): boolean =>
  fields.exitCode === 0
  && fields.genInfraError === null
  && fields.verifyInfraError === null
  && fields.armValid
  && fields.tscExitCode === 0
  && fields.tscErrors === 0
  && fields.vitestExitCode === 0
  && fields.vitestSuccess
  && fields.observedTotal === EXPECTED_TEST_COUNT
  && fields.observedCore === CORE_TEST_COUNT
  && fields.observedUx === UX_TEST_COUNT
  && fields.testsPassed === EXPECTED_TEST_COUNT
  && fields.testsFailed === 0
  && fields.corePassed === CORE_TEST_COUNT
  && fields.uxPassed === UX_TEST_COUNT
  && fields.failedTestsCount === 0

export const parseVitestReport = (rawJson: string, vitestExitCode: number | null): ParsedVitestReport => {
  const parsed = JSON.parse(rawJson) as {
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

  const vitestSuccess = parsed.success === true
  const assertions = parsed.testResults?.flatMap((file) => file.assertionResults ?? []) ?? []
  const observedTotal = assertions.length
  let observedCore = 0
  let observedUx = 0
  let testsPassed = 0
  let corePassed = 0
  let uxPassed = 0
  const failedTests: Array<FailedAssertion> = []

  for (const assertion of assertions) {
    const category = assertion.title.includes("[core]")
      ? "core"
      : assertion.title.includes("[ux]")
        ? "ux"
        : "other"
    if (category === "core") observedCore++
    else if (category === "ux") observedUx++
    if (assertion.status === "passed") {
      testsPassed++
      if (category === "core") corePassed++
      if (category === "ux") uxPassed++
    } else {
      failedTests.push({
        title: assertion.title,
        category,
        message: (assertion.failureMessages?.[0] ?? `Status: ${assertion.status}`).split("\n").slice(0, 4).join(" | ")
      })
    }
  }

  let runnerInfraError: string | null = null
  const countMismatch = observedTotal !== EXPECTED_TEST_COUNT
    || observedCore !== CORE_TEST_COUNT
    || observedUx !== UX_TEST_COUNT

  if (countMismatch) {
    const loadError = parsed.testResults?.map((f) => f.message ?? "").filter((m) => m.length > 0).join("; ")
    const message = loadError
      || `Expected ${EXPECTED_TEST_COUNT} assertions (${CORE_TEST_COUNT} core, ${UX_TEST_COUNT} ux), got ${observedTotal} (${observedCore} core, ${observedUx} ux)`
    failedTests.push({ title: "Module load/execution", category: "other", message })
    if (observedTotal > 0) runnerInfraError = message
  } else if (testsPassed === EXPECTED_TEST_COUNT && (vitestExitCode !== 0 || !vitestSuccess)) {
    runnerInfraError = `vitest reported ${testsPassed}/${EXPECTED_TEST_COUNT} passed but exited with status=${String(vitestExitCode)}, success=${String(vitestSuccess)}`
  }

  const testsFailed = Math.max(0, observedTotal - testsPassed)
  return {
    vitestSuccess,
    observedTotal,
    observedCore,
    observedUx,
    testsPassed,
    testsFailed,
    corePassed,
    uxPassed,
    failedTests,
    runnerInfraError
  }
}

export const preserveGenInfraError = (
  exitCode: number | null,
  recordedGenInfraError: string | null | undefined
): string | null =>
  recordedGenInfraError ?? (exitCode !== 0 ? `codex exited with status ${String(exitCode)}` : null)
