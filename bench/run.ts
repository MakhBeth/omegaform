import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { cpus, platform, release, totalmem } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { type Browser, chromium } from "playwright"
import { build, preview } from "vite"
import type { Tally } from "./page.ts"

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, "..", "dist", "bench")
const label = process.argv[2] ?? "run"
const fields = Number(process.argv[3] ?? 100)
const auto = process.argv[4] === "auto"
const query = `fields=${fields}${auto ? "&auto" : ""}`
const runs = 10
const warmup = 20
const edits = 100

interface Phase {
  readonly mounts: Array<number>
  readonly latencies: Array<number>
  readonly flushes: Array<number>
  readonly decodes: Array<number>
  readonly views: Array<Readonly<Record<string, number>>>
}

const phase = (): Phase => ({ mounts: [], latencies: [], flushes: [], decodes: [], views: [] })

const percentile = (values: ReadonlyArray<number>, p: number) => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? Number.NaN
}

const round = (value: number) => Math.round(value * 100) / 100

const summary = (values: ReadonlyArray<number>) => ({
  median: round(percentile(values, 0.5)),
  p95: round(percentile(values, 0.95))
})

const perEdit = (tallies: ReadonlyArray<number>, total: number) => round(tallies.reduce((a, b) => a + b, 0) / total)

const viewsPerEdit = (views: ReadonlyArray<Readonly<Record<string, number>>>, total: number) => {
  const sums: Record<string, number> = {}
  for (const tally of views) {
    for (const [name, count] of Object.entries(tally)) sums[name] = (sums[name] ?? 0) + count
  }
  return Object.fromEntries(Object.entries(sums).map(([name, count]) => [name, round(count / total)]))
}

const once = async (browser: Browser, url: string, before: Phase, after: Phase) => {
  const page = await browser.newPage()
  await page.goto(url)
  await page.waitForFunction(() => window.bench !== undefined)
  before.mounts.push(await page.evaluate(() => window.bench!.mounted))
  const typeAlong = (count: number) =>
    page.evaluate(async (count) => {
      const latencies: Array<number> = []
      for (let index = 0; index < count; index++) latencies.push(await window.bench!.edit(index % 2 === 0 ? "a" : ""))
      return latencies
    }, count)
  const take = () => page.evaluate(() => window.bench!.take())
  const record = (into: Phase, latencies: ReadonlyArray<number>, tally: Tally) => {
    into.latencies.push(...latencies)
    into.flushes.push(...tally.flushes)
    into.decodes.push(tally.decodes)
    into.views.push(tally.views)
  }

  await typeAlong(warmup)
  await take()
  record(before, await typeAlong(edits), await take())

  await page.evaluate(() => window.bench!.submit())
  const submitted = await take()
  await typeAlong(warmup)
  await take()
  record(after, await typeAlong(edits), await take())
  await page.close()
  return submitted
}

const report = (into: Phase, total: number) => ({
  latency: summary(into.latencies),
  flush: summary(into.flushes),
  decodesPerEdit: perEdit(into.decodes, total)
})

await build({ root: here, configFile: false, mode: "production", logLevel: "warn", build: { outDir, emptyOutDir: true } })
// Cross-origin isolated, the page's clock ticks in microseconds rather than in tenths of a millisecond.
const isolated = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" }
const server = await preview({
  root: here,
  configFile: false,
  logLevel: "warn",
  build: { outDir },
  preview: { port: 0, headers: isolated }
})
const url = server.resolvedUrls?.local[0]
if (url === undefined) throw new Error("vite preview gave no local URL")

const browser = await chromium.launch()
try {
  const [before, after] = [phase(), phase()]
  for (let run = 0; run < runs; run++) await once(browser, `${url}?${query}`, before, after)
  // Timing every view slows the edits down: views are counted on a run of their own.
  const [counted, countedAfter] = [phase(), phase()]
  const submit = await once(browser, `${url}?${query}&count`, counted, countedAfter)
  const results = {
    mount: summary(before.mounts),
    typing: { ...report(before, runs * edits), viewsPerEdit: viewsPerEdit(counted.views, edits) },
    submit: { decodes: submit.decodes, views: submit.views },
    withErrors: { ...report(after, runs * edits), viewsPerEdit: viewsPerEdit(countedAfter.views, edits) }
  }

  const { version: effect } = Schema.decodeSync(
    Schema.fromJsonString(Schema.Struct({ version: Schema.String }))
  )(readFileSync(join(here, "..", "node_modules", "effect", "package.json"), "utf8"))
  const os = platform() === "darwin"
    ? `macOS ${execFileSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).trim()}`
    : `${platform()} ${release()}`
  const output = {
    label,
    date: new Date().toISOString(),
    command: `pnpm bench ${label} ${fields}${auto ? " auto" : ""}`,
    browser: `Chromium ${browser.version()} headless, cross-origin isolated`,
    machine: `${cpus()[0]?.model ?? "unknown"}, ${cpus().length} cores, ${Math.round(totalmem() / 2 ** 30)} GB`,
    os,
    node: process.version,
    effect,
    setup: { fields, runs, warmup, edits, field: "f0", values: ["a", ""] },
    results
  }
  mkdirSync(join(here, "results"), { recursive: true })
  const file = join(here, "results", `${output.date.slice(0, 10)}-${label}.json`)
  writeFileSync(file, `${JSON.stringify(output, null, 2)}\n`)
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n${file}\n`)
} finally {
  await browser.close()
  await server.close()
}
