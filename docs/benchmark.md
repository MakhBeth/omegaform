# AI agent and code benchmark

OmegaForm claims three benefits for human/agentic workflows: fewer tokens, less boilerplate, and deterministic UX and accessibility instead of per-screen AI improvisation. This benchmark measures all three on the same realistic form, against the same hidden browser test suite.

## The task

Every implementation builds `SupplierPage` for the shared schema and save command in [`bench/agent/contract.ts`](../bench/agent/contract.ts):

- `name` (required text, prefilled with `"Ada"`) and `email` (required email pattern)
- `tier` (`"Standard" | "Priority"`, rendered as visible radio buttons rather than a `<select>`)
- `contacts` (repeatable array of `{ name, phone }` with stable row keys, Add / Remove, and `minLength(1)`)
- `payout` (tagged union: `Card { holder }` or `Transfer { iban }`)
- `notes` (nullable string, marked `(optional)` with no `*` on required fields)
- `SaveSupplier` Effect command (in-flight saving state with disabled inputs, focusable `aria-disabled="true"` submit button, no double submit, `role="status"` announcement, and server-side `OmegaForm.Rejected` errors)

Every candidate is verified in Chromium by the same 12-test Playwright suite ([`bench/agent/suite.ts`](../bench/agent/suite.ts)) checking observable DOM, ARIA, keyboard, focus, validation timing, dynamic rows, branch switching, saving state, and server rejection behavior.

## 1. Reference implementations (12/12 browser tests)

All three hand-checked reference implementations live in `bench/agent/` and run in CI via [`test/bench/agent-contract.browser.test.ts`](../test/bench/agent-contract.browser.test.ts). All three pass 12/12 checks.

| Implementation | File | LOC | Code tokens | Bytes | vs Manual (LOC / tokens) |
| --- | --- | ---: | ---: | ---: | --- |
| **OmegaForm (`AutoGen`)** | [`omega-autogen.ts`](../bench/agent/omega-autogen.ts) | **26** | **255** | 1,052 | **13.3×** fewer / **14.6×** fewer |
| **OmegaForm (explicit `Input`)** | [`omega-explicit.ts`](../bench/agent/omega-explicit.ts) | **48** | **478** | 2,079 | **7.2×** fewer / **7.8×** fewer |
| **Manual Effect UI** | [`manual.ts`](../bench/agent/manual.ts) | **347** | **3,734** | 15,142 | baseline |

Even without `AutoGen`, binding fields explicitly with `Input`, `array` and `tag` cuts the file size by more than 7× while keeping full control over markup and layout.

## 2. AI coding agent benchmark (`codex-cli 0.180.0`)

To measure real token usage, generated lines of code, compile errors and UX/a11y regressions, [`bench/agent/eval.ts`](../bench/agent/eval.ts) runs a coding agent (`codex exec --ephemeral --json -s read-only`, reasoning `medium`) in an isolated temp directory containing only `contract.ts` — with no access to `src/`, the reference implementations, or the test suite.

Both arms receive the same Effect UI 4.2.1 API reference so the manual arm is not penalized on framework syntax; the OmegaForm arm adds a ~35-line OmegaForm reference (~375 extra input tokens).

We test **two prompt scenarios** (3 single-shot trials per arm, 12 total trials):

### Scenario A — Natural product prompt

A realistic prompt asking for *"a clean, accessible, production-ready Effect UI form"* for `Supplier` and `SaveSupplier`, without enumerating a 12-point form-UX checklist in the prompt. Raw data: [`bench/results/2026-12-25-agent-eval-natural.json`](../bench/results/2026-12-25-agent-eval-natural.json).

| Metric (median across 3 runs) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Output tokens** | 4,522 | **311** | **14.5× fewer** (-93.1%) |
| **Reasoning tokens** | 410 | **21** | **19.5× fewer** (-94.9%) |
| **Generated LOC** | 604 | **37** | **16.3× fewer** (-93.9%) |
| **TypeScript errors (total / median)** | 16 / 7 | **0 / 0** | **0 compile errors** |
| **UX & a11y checks passed** | 4 / 12 | **12 / 12** | **+8 checks passed** |
| **Full-pass runs (0 TS err & 12/12)** | 0 / 3 | **3 / 3** | **100% vs 0%** |
| **Wall-clock time** | 95.4 s | **10.7 s** | **8.9× faster** |

Per-run breakdown (Manual Effect UI, natural prompt):

- **Run 1:** 574 LOC, 4,948 output tokens, **9 TS errors** (`exactOptionalPropertyTypes` / `attrs` mismatches), **10/12 tests** (missed `(optional)` / no-asterisk labeling and focusable `aria-disabled="true"` saving button).
- **Run 2:** 604 LOC, 4,522 output tokens, 0 TS errors, **4/12 tests** (missed labeling convention, error summary before submit, summary focus and jump links, live error clearing, row min-length/removal handling, focusable saving button, server rejection clearing, and decoding empty `notes` to `null`).
- **Run 3:** 619 LOC, 4,312 output tokens, **7 TS errors**, **4/12 tests** (same 8 UX/a11y failures as Run 2).

Per-run breakdown (OmegaForm, natural prompt):

- **Runs 1–3:** 37 LOC on every run, 293–315 output tokens, **0 TS errors**, **12/12 tests** on all 3 runs.

### Scenario B — Exhaustive 12-point UX specification prompt

What if the developer writes out every single one of the 12 UX and accessibility rules explicitly in the prompt so a frontier model can satisfy all of them manually? Raw data: [`bench/results/2026-12-25-agent-eval-detailed.json`](../bench/results/2026-12-25-agent-eval-detailed.json).

| Metric (median across 3 runs) | Manual Effect UI | OmegaForm | Difference |
| --- | ---: | ---: | --- |
| **Output tokens** | 4,024 | **283** | **14.2× fewer** (-93.0%) |
| **Reasoning tokens** | 553 | **9** | **61.4× fewer** (-98.4%) |
| **Generated LOC** | 477 | **36** | **13.3× fewer** (-92.5%) |
| **TypeScript errors (total / median)** | 0 / 0 | **0 / 0** | parity |
| **UX & a11y checks passed** | 12 / 12 | **12 / 12** | parity |
| **Full-pass runs (0 TS err & 12/12)** | 3 / 3 | **3 / 3** | parity |
| **Wall-clock time** | 84.7 s | **10.5 s** | **8.1× faster** |

Even when every UX edge case is spelled out in the prompt and the manual arm reaches 12/12, OmegaForm still cuts **output tokens by 93%**, **generated code by 92.5%**, and **generation time by 8×** — and leaves a 36-line file instead of a 477–619-line file for future edits and reviews.

## Methodology notes and limits

- **Input tokens:** `codex exec` includes its own CLI system prompt (~14k tokens, mostly cached). Adding the OmegaForm API reference adds ~375 input tokens (`15,144` vs `14,767` in Scenario A), which is paid back more than 11× over by the output token savings on the very first form — and compounds every time an agent reads or modifies that screen later.
- **Single-shot evaluation:** Each trial measures first-pass output without a compile/test retry loop. In an interactive agent loop, fixing the 7–9 TypeScript errors and 2–8 UX failures in Scenario A would add additional turns and tokens to the manual arm.
- **Scope:** Results reflect one form (`Supplier`), one CLI/model (`codex-cli 0.180.0`, reasoning `medium`), 3 runs per arm, and OmegaForm's documented UX contract (which is why both the natural prompt and the explicit 12-rule spec prompt are reported).

## Reproduce

```bash
# 1. Verify all 3 reference implementations against the 12 browser tests (36 tests total)
pnpm exec vitest run test/bench/agent-contract.browser.test.ts

# 2. Measure LOC and code tokens on the reference implementations
node bench/agent/metrics.ts

# 3. Re-run the live AI agent eval (requires `codex` CLI)
pnpm bench:agent -- --scenario natural --runs 3 --label agent-eval-natural
pnpm bench:agent -- --scenario detailed --runs 3 --label agent-eval-detailed
```
