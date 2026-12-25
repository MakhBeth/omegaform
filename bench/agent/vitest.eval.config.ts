import { resolve } from "node:path"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

const repoRoot = resolve(import.meta.dirname, "..", "..")
const evalTest = process.env["BENCH_EVAL_TEST"] ?? "bench/agent/.tmp/missing.browser.test.ts"

export default defineConfig({
  resolve: {
    alias: {
      "@omega-effect/form": resolve(repoRoot, "src/index.ts")
    }
  },
  optimizeDeps: { include: ["effect", "effect/ui", "effect/ui/html", "effect/ui/kit"] },
  test: {
    include: [evalTest],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: "chromium" }]
    }
  }
})
