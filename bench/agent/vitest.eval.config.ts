import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

export default defineConfig({
  optimizeDeps: { include: ["effect", "effect/ui", "effect/ui/html", "effect/ui/kit"] },
  test: {
    include: ["bench/agent/.tmp/candidate.browser.test.ts"],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: "chromium" }]
    }
  }
})
