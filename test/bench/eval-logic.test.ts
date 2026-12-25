import { describe, expect, it } from "vitest"
import {
  assertCandidateIntegrity,
  computeFullPass,
  parseVitestReport,
  preserveGenInfraError,
  sha256
} from "../../bench/agent/scoring.ts"

const makeAssertions = (
  core: number,
  ux: number,
  extra: ReadonlyArray<{ readonly title: string; readonly status: string }> = []
) => [
  ...Array.from({ length: core }, (_, i) => ({ title: `${i + 1}. [core] check ${i + 1}`, status: "passed" })),
  ...Array.from({ length: ux }, (_, i) => ({ title: `${core + i + 1}. [ux] check ${i + 1}`, status: "passed" })),
  ...extra
]

const fullPassBase = {
  exitCode: 0,
  genInfraError: null,
  verifyInfraError: null,
  armValid: true,
  tscExitCode: 0,
  tscErrors: 0,
  vitestExitCode: 0,
  vitestSuccess: true,
  observedTotal: 13,
  observedCore: 7,
  observedUx: 6,
  testsPassed: 13,
  testsFailed: 0,
  corePassed: 7,
  uxPassed: 6,
  failedTestsCount: 0
} as const

describe("bench/agent/scoring", () => {
  it("accepts a clean 13-test report (7 core, 6 ux)", () => {
    const raw = JSON.stringify({ success: true, testResults: [{ assertionResults: makeAssertions(7, 6) }] })
    const report = parseVitestReport(raw, 0)
    expect(report.runnerInfraError).toBeNull()
    expect(report.testsPassed).toBe(13)
    expect(report.testsFailed).toBe(0)
    expect(computeFullPass({
      ...fullPassBase,
      verifyInfraError: report.runnerInfraError,
      vitestSuccess: report.vitestSuccess,
      observedTotal: report.observedTotal,
      observedCore: report.observedCore,
      observedUx: report.observedUx,
      testsPassed: report.testsPassed,
      testsFailed: report.testsFailed,
      corePassed: report.corePassed,
      uxPassed: report.uxPassed,
      failedTestsCount: report.failedTests.length
    })).toBe(true)
  })

  it("rejects extra skipped assertions even when Vitest exits 0 with success=true", () => {
    const raw = JSON.stringify({
      success: true,
      testResults: [{
        assertionResults: makeAssertions(7, 6, [{ title: "14. [core] skipped extra", status: "skipped" }])
      }]
    })
    const report = parseVitestReport(raw, 0)
    expect(report.observedTotal).toBe(14)
    expect(report.testsFailed).toBe(1)
    expect(report.runnerInfraError).not.toBeNull()
    expect(computeFullPass({
      ...fullPassBase,
      verifyInfraError: report.runnerInfraError,
      observedTotal: report.observedTotal,
      observedCore: report.observedCore,
      observedUx: report.observedUx,
      testsPassed: report.testsPassed,
      testsFailed: report.testsFailed,
      failedTestsCount: report.failedTests.length
    })).toBe(false)
  })

  it("prevents negative failure counts when extra assertions pass", () => {
    const raw = JSON.stringify({
      success: true,
      testResults: [{ assertionResults: makeAssertions(8, 6) }]
    })
    const report = parseVitestReport(raw, 0)
    expect(report.testsFailed).toBe(0)
    expect(report.observedTotal).toBe(14)
    expect(report.runnerInfraError).not.toBeNull()
    expect(computeFullPass({
      ...fullPassBase,
      verifyInfraError: report.runnerInfraError,
      observedTotal: report.observedTotal,
      observedCore: report.observedCore,
      testsPassed: report.testsPassed,
      failedTestsCount: report.failedTests.length
    })).toBe(false)
  })

  it("rejects runner-level non-zero exit or success=false despite 13 passed assertions", () => {
    const raw = JSON.stringify({ success: false, testResults: [{ assertionResults: makeAssertions(7, 6) }] })
    const report = parseVitestReport(raw, 1)
    expect(report.runnerInfraError).not.toBeNull()
    expect(computeFullPass({
      ...fullPassBase,
      verifyInfraError: report.runnerInfraError,
      vitestExitCode: 1,
      vitestSuccess: report.vitestSuccess
    })).toBe(false)
  })

  it("preserves failed generation status during replay", () => {
    const genError = preserveGenInfraError(1, null)
    expect(genError).toContain("exited with status 1")
    expect(computeFullPass({ ...fullPassBase, exitCode: 1, genInfraError: genError })).toBe(false)
  })

  it("validates candidate SHA-256 integrity before replay evaluation", () => {
    const original = "export const SupplierPage = 1\n"
    const hash = sha256(original)
    expect(assertCandidateIntegrity("c.ts", hash, original)).toBe(hash)
    expect(() => assertCandidateIntegrity("c.ts", hash, `${original}// edited\n`)).toThrow(/integrity mismatch/i)
    expect(() => assertCandidateIntegrity("c.ts", undefined, original)).toThrow(/missing recorded/i)
  })
})
