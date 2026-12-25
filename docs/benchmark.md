# AI agent and code benchmark

This benchmark measures what OmegaForm changes in practice on a realistic domain form: reference file size, generated output tokens, lines of code, TypeScript compile errors, core functionality/accessibility, and conformance to OmegaForm's documented UX contract.

## The task

Every implementation builds `SupplierPage` against the shared public schema and Effect command in [`bench/agent/contract.ts`](../bench/agent/contract.ts):

- `name` (required text, prefilled with `"Ada"`) and `email` (required email pattern)
- `tier` (`"Standard" | "Priority"`)
- `contacts` (repeatable array of `{ name, phone }` with stable row keys, Add / Remove, and `minLength(1)`)
- `payout` (tagged union: `Card { holder }` or `Transfer { iban }`)
- `notes` (nullable string)
- `SaveSupplier` Effect command (in-flight saving state, server-side `OmegaForm.Rejected` errors, and confirmation output)

The private test fixture ([`bench/agent/harness.ts`](../bench/agent/harness.ts)) and 13-test Chromium Playwright suite ([`bench/agent/suite.ts`](../bench/agent/suite.ts)) are never shown to the agent. The suite separates two categories:

- **Core functionality & standard accessibility (7 `[core]` checks):** visible associated labels with unique IDs and initial values, inline ARIA errors (`aria-invalid` + `aria-describedby`), dynamic add/remove rows preserving surviving DOM identity and enforcing `minLength(1)`, tagged union branch switching, server rejection display with stale-confirmation and edit clearing, decoded payload verification across both `Transfer` (`notes: null`) and `Card` (modified name, 2 contacts, non-empty `notes`), and Enter submission.
- **OmegaForm UX contract conventions (6 `[ux]` checks):** `(optional)` without `*`, submit-only validation before first submit, visible radios instead of `<select>`, error summary inside the form immediately before submit (no intervening editable controls) with focus transfer (excluding `body` and `<form>`) and keyboard link navigation, live error clearing after submit, and focusable `aria-disabled="true"` submit button while disabling inputs and announcing saving status.

## 1. Reference implementations (13/13 browser tests)

All three hand-checked reference implementations live in `bench/agent/` and run in CI via [`test/bench/agent-contract.browser.test.ts`](../test/bench/agent-contract.browser.test.ts). All three pass 13/13 checks (7/7 `[core]`, 6/6 `[ux]`).

`Manual Effect UI` ([`bench/agent/manual.ts`](../bench/agent/manual.ts)) is a hand-built Effect UI component using `Schema.decodeUnknownResult` and `SchemaIssue.makeFormatterStandardSchemaV1` for schema-driven validation without duplicating rules. Code lexical counts (`Lexical units`) come from the project's TypeScript lexer in [`bench/agent/metrics.ts`](../bench/agent/metrics.ts) (skipping comments and recognizing strings, templates, regexes, and compound operators — distinct from LLM API tokens below).

| Implementation | File | LOC | Lexical units | Bytes | vs Manual (LOC / lexical units) |
| --- | --- | ---: | ---: | ---: | --- |
| **OmegaForm (`AutoGen`)** | [`omega-autogen.ts`](../bench/agent/omega-autogen.ts) | **29** | **283** | 1,175 | **13.2×** fewer / **13.2×** fewer |
| **OmegaForm (explicit `Input`)** | [`omega-explicit.ts`](../bench/agent/omega-explicit.ts) | **51** | **516** | 2,202 | **7.5×** fewer / **7.2×** fewer |
| **Manual Effect UI** | [`manual.ts`](../bench/agent/manual.ts) | **384** | **3,734** | 16,340 | baseline |

## 2. Live AI coding agent benchmark (`gpt-6.3-astra`, `codex-cli 0.180.0`)

[`bench/agent/eval.ts`](../bench/agent/eval.ts) runs `codex exec --ephemeral --json -s read-only -m gpt-6.3-astra --effort medium` in a disposable temp directory containing only the public `contract.ts`. Arms run in **interleaved order** (`manual`, `omegaform`, `manual`, `omegaform`, `manual`, `omegaform`) to avoid caching or load skew (`cachedInputTokens` was `9,344` on every trial).

This is a **documentation-assisted** generation benchmark: both arms receive the same Effect UI 4.2.1 reference (including `Schema.decodeUnknownResult`, `SchemaIssue`, `Validation`, and `effect/ui/kit` primitives `Field`, `Fieldset`, `Form`, `FormFocusInvalid`) illustrated with an unrelated `Signup` schema; the OmegaForm arm adds a generic `@omega-effect/form` rendering pattern using the same unrelated `Signup` schema (including `AutoGen`, `Errors`, `Status`, and clearing confirmation on `submit`, adding ~418 input tokens). Allowed imports are enforced per arm before candidate execution, and every generated candidate is saved under `bench/results/*.candidates/` for independent audit and `--replay` verification.

### Scenario A — Detailed 12-point UX specification (primary parity comparison)

All 12 UX and accessibility rules are stated explicitly in the prompt so both arms target the exact same specification. Raw data and saved candidates: [`bench/results/2026-12-25-agent-eval-detailed.json`](../bench/results/2026-12-25-agent-eval-detailed.json).

| Metric (median [min–max], 3 interleaved runs per arm) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Input / cached input tokens** | 14,984 / 9,344 | 15,401 / 9,344 | +417 input |
| **Output tokens** | 4,506 [4,106–5,382] | **369** [352–369] | **12.2× fewer** (-91.8%) |
| **Reasoning tokens** (included in output) | 550 | **29** | **19.0× fewer** |
| **Total tokens** (input + output) | 19,490 | **15,770** | **-19.1%** |
| **Generated LOC** | 568 [561–686] | **45** [45–45] | **12.6× fewer** (-92.1%) |
| **TypeScript errors (total / median)** | 16 / 4 (12, 4, 0) | **0 / 0** (0, 0, 0) | **0 compile errors** |
| **Core functionality & a11y (`[core]`)** | 7 / 7 (1, 7, 7) | **7 / 7** (7, 7, 7) | 3/3 vs 2/3 |
| **OmegaForm UX contract (`[ux]`)** | 6 / 6 (1, 6, 6) | **6 / 6** (6, 6, 6) | 3/3 vs 2/3 |
| **Full-pass runs (0 TS err & 13/13)** | 1 / 3 | **3 / 3** | **100% vs 33%** |
| **Wall-clock generation time** | 95.1 s [86.7–112.5 s] | **12.0 s** [11.2–12.9 s] | **7.9× faster** |

In the manual arm, Run 1 accessed `$.state` instead of `$.model` (12 TypeScript errors, breaking runtime rendering: 2/13 tests); Run 2 passed 13/13 at runtime but failed `tsc --noEmit` with 4 Effect UI `attrs` typing errors caused by ARIA literal widening (`"aria-invalid"` inferred as `string | undefined` instead of `AriaBoolean | undefined`); Run 3 achieved a full pass at 686 LOC and 5,382 output tokens. All three OmegaForm runs passed `tsc --noEmit` and 13/13 browser tests cleanly at 45 LOC.

### Scenario B — Natural product prompt

A shorter prompt asking for *"a clean, accessible, production-ready Effect UI form"* for `Supplier` and `SaveSupplier` without listing OmegaForm's 12 UX rules. Raw data and saved candidates: [`bench/results/2026-12-25-agent-eval-natural.json`](../bench/results/2026-12-25-agent-eval-natural.json).

| Metric (median [min–max], 3 interleaved runs per arm) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Input / cached input tokens** | 14,573 / 9,344 | 14,992 / 9,344 | +419 input |
| **Output tokens** | 5,350 [4,553–6,250] | **389** [375–391] | **13.8× fewer** (-92.7%) |
| **Reasoning tokens** (included in output) | 445 | **21** | **21.2× fewer** |
| **Total tokens** (input + output) | 19,919 | **15,381** | **-22.8%** |
| **Generated LOC** | 660 [539–665] | **48** [48–50] | **13.8× fewer** (-92.7%) |
| **TypeScript errors (total / median)** | 19 / 9 (0, 10, 9) | **0 / 0** (0, 0, 0) | **0 compile errors** |
| **Core functionality & a11y (`[core]`)** | 7 / 7 (7, 7, 7) | **7 / 7** (7, 7, 7) | parity |
| **OmegaForm UX contract (`[ux]`)** | 4 / 6 (4, 4, 4) | **6 / 6** (6, 6, 6) | **deterministic UX** |
| **Full-pass runs (0 TS err & 13/13)** | 0 / 3 | **3 / 3** | **100% vs 0%** |
| **Wall-clock generation time** | 111.2 s [96.6–130.0 s] | **12.7 s** [11.4–13.2 s] | **8.7× faster** |

Under the natural prompt, the manual arm passed all 7/7 core functionality and standard accessibility checks on every run, but produced 19 Effect UI `attrs` TypeScript errors across 2 of 3 runs (ARIA literal widening on `"aria-invalid"`) and failed 2 of 6 OmegaForm UX contract checks on every run: placing the error summary at the top/outside the form instead of immediately before submit (`[ux]` check 11), and using native `disabled` on the submit button while saving instead of focusable `aria-disabled="true"` (`[ux]` check 13). OmegaForm passed 0 TS errors and 13/13 checks on all 3 runs using the generic OmegaForm pattern from its API reference without repeating those UX rules in the task prompt.

## Methodology notes and limits

- **Output vs total tokens:** `codex exec` carries a ~14k-token CLI system prompt (~9.3k cached). Adding the OmegaForm API reference adds ~418 input tokens, while generated output tokens drop by **91.8%–92.7%** and single-turn total tokens drop by **19.1%–22.8%**. Multi-turn editing/maintenance workflows were not measured here.
- **Documentation-assisted prompt:** In the natural scenario, the OmegaForm API reference shows a complete generic `Signup` rendering pattern (`AutoGen`, `Errors`, `Status`, `Attempted`), while the manual prompt shows Effect UI primitives and schema-decoding building blocks rather than a full multi-section form template.
- **Single-shot evaluation:** Each trial evaluates first-pass output without a compile/test self-repair loop.
- **Execution environment:** Generation runs via `codex exec -s read-only` in a disposable temp directory with token-level import enforcement before execution; type-checking and Chromium verification run locally in Vitest against the repository's dependencies (not a separate VM/container).
- **Provenance and replay:** The 12 published candidates were generated using the prompts at commit `d8c9dc7` (the historical generation-time working-tree dirty state is recorded as `"unknown"`). The shared Effect UI reference in `prompts.ts` was subsequently expanded to demonstrate `$.model` following the manual arm's first detailed trial. All 12 candidates were re-verified against the final committed browser suite via `--replay` (which validates each candidate's `candidateSha256` before evaluation and records `promptSourceCommit`, `verifiedAtCommit`, `verifiedDirty`, and `harnessHashes`). Fresh generations using the updated prompt may produce different results.
- **Scope:** Results cover one domain form (`Supplier`), one model (`gpt-6.3-astra`, `effort=medium`), and 3 runs per arm per scenario. Core checks verify the benchmark's interaction contract (radio payout controls, contact fieldsets, and removable last contact) rather than every possible alternative widget layout.

## Reproduce and audit

```bash
# 1. Verify all 3 reference implementations against the 13 browser checks (39 tests total)
pnpm exec vitest run test/bench/agent-contract.browser.test.ts

# 2. Measure LOC and lexical units on the reference implementations
node bench/agent/metrics.ts

# 3. Replay all 12 saved AI candidates locally without calling any model
node bench/agent/eval.ts --replay bench/results/2026-12-25-agent-eval-detailed.json
node bench/agent/eval.ts --replay bench/results/2026-12-25-agent-eval-natural.json

# 4. Run fresh AI agent trials (requires `codex` CLI)
pnpm bench:agent --scenario detailed --model gpt-6.3-astra --effort medium --runs 3 --label my-detailed
pnpm bench:agent --scenario natural --model gpt-6.3-astra --effort medium --runs 3 --label my-natural
```
