# AI agent and code benchmark

This benchmark measures what changes in practice when you build a realistic form with OmegaForm. It compares the size of the reference files, the output tokens and lines of code that an agent generates, and the TypeScript errors. It also checks core functionality, accessibility and the UX rules that OmegaForm documents.

## The task

Every implementation builds `SupplierPage` against the shared public schema and Effect command in [`bench/agent/contract.ts`](../bench/agent/contract.ts):

- `name` (required text, prefilled with `"Ada"`) and `email` (required email pattern)
- `tier` (`"Standard" | "Priority"`)
- `contacts` (repeatable array of `{ name, phone }` with stable row keys, Add / Remove, and `minLength(1)`)
- `payout` (tagged union: `Card { holder }` or `Transfer { iban }`)
- `notes` (nullable string)
- `SaveSupplier` Effect command (a state while the form saves, `OmegaForm.Rejected` errors from the server, and a confirmation)

The private test fixture ([`bench/agent/harness.ts`](../bench/agent/harness.ts)) and 13-test Chromium Playwright suite ([`bench/agent/suite.ts`](../bench/agent/suite.ts)) are never shown to the agent. The suite has two categories:

- **Core functionality and standard accessibility (7 `[core]` checks):**
  - Labels are visible and linked to their controls, with unique IDs and initial values.
  - Inline errors use `aria-invalid` and `aria-describedby`.
  - People can add and remove rows. The rows that remain keep their DOM elements, and `minLength(1)` is enforced.
  - People can switch between the branches of the tagged union.
  - Server errors appear, the old confirmation goes away, and an edit clears the error.
  - The decoded payload is right for both `Transfer` (`notes: null`) and `Card` (modified name, 2 contacts, non-empty `notes`).
  - Enter submits the form.
- **UX rules of OmegaForm (6 `[ux]` checks):**
  - Optional fields say `(optional)`, and required fields have no `*`.
  - Nothing is validated before the first submit.
  - Choices are visible radio buttons, not a `<select>`.
  - The error summary is inside the form, immediately before the submit button, with no editable controls in between. After a failed submit it receives the focus (focus on `body` or `<form>` doesn't count), and people can follow its links with the keyboard.
  - After a submit, each error goes away as soon as people fix it.
  - While the form saves, the inputs are disabled and the status is announced. The submit button has `aria-disabled="true"` and can keep the focus.

## 1. Reference implementations (13/13 browser tests)

We checked all three reference implementations by hand. They live in `bench/agent/` and run in CI through [`test/bench/agent-contract.browser.test.ts`](../test/bench/agent-contract.browser.test.ts). All three pass 13/13 checks (7/7 `[core]`, 6/6 `[ux]`).

`Manual Effect UI` ([`bench/agent/manual.ts`](../bench/agent/manual.ts)) is an Effect UI component written by hand. It validates from the schema with `Schema.decodeUnknownResult` and `SchemaIssue.makeFormatterStandardSchemaV1`, so it doesn't duplicate any rules.

The project's TypeScript lexer in [`bench/agent/metrics.ts`](../bench/agent/metrics.ts) counts the `Lexical units`. It skips comments and recognizes strings, templates, regexes and compound operators. These units are not the LLM API tokens that appear below.

| Implementation | File | LOC | Lexical units | Bytes | vs Manual (LOC / lexical units) |
| --- | --- | ---: | ---: | ---: | --- |
| **OmegaForm (`AutoGen`)** | [`omega-autogen.ts`](../bench/agent/omega-autogen.ts) | **29** | **283** | 1,175 | **13.2×** fewer / **13.2×** fewer |
| **OmegaForm (explicit `Input`)** | [`omega-explicit.ts`](../bench/agent/omega-explicit.ts) | **51** | **516** | 2,202 | **7.5×** fewer / **7.2×** fewer |
| **Manual Effect UI** | [`manual.ts`](../bench/agent/manual.ts) | **384** | **3,734** | 16,340 | baseline |

## 2. Live AI coding agent benchmark (`gpt-6.3-astra`, `codex-cli 0.180.0`)

[`bench/agent/eval.ts`](../bench/agent/eval.ts) runs `codex exec --ephemeral --json -s read-only -m gpt-6.3-astra --effort medium` in a temporary directory that contains only the public `contract.ts`. The two arms run in **interleaved order** (`manual`, `omegaform`, `manual`, `omegaform`, `manual`, `omegaform`), so that caching and server load don't favour one of them. `cachedInputTokens` was `9,344` on every trial.

This benchmark is **documentation-assisted**, which means that the agent receives API documentation in the prompt:

- **Both arms** receive the same reference for Effect UI 4.2.1. It covers `Schema.decodeUnknownResult`, `SchemaIssue`, `Validation`, and the `effect/ui/kit` primitives `Field`, `Fieldset`, `Form` and `FormFocusInvalid`. Its examples use an unrelated `Signup` schema.
- **The OmegaForm arm** also receives a generic example of a form drawn with `@omega-effect/form`, on the same `Signup` schema. It covers `AutoGen`, `Errors`, `Status` and how to clear the confirmation on `submit`. It adds about 418 input tokens.

Before a candidate runs, the harness checks that it uses only the imports that its arm allows. Every candidate is saved under `bench/results/*.candidates/`, so that anyone can audit it or verify it with `--replay`.

### Scenario A — Detailed 12-point UX specification (primary parity comparison)

The prompt states all 12 UX and accessibility rules, so both arms work from exactly the same specification. Raw data and saved candidates: [`bench/results/2026-12-25-agent-eval-detailed.json`](../bench/results/2026-12-25-agent-eval-detailed.json).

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

The three runs of the manual arm ended differently:

- **Run 1** used `$.state` instead of `$.model`. This caused 12 TypeScript errors and broke the rendering, so only 2/13 tests passed.
- **Run 2** passed 13/13 tests but failed `tsc --noEmit` with 4 errors on Effect UI `attrs`. TypeScript inferred `"aria-invalid"` as `string | undefined` instead of `AriaBoolean | undefined`.
- **Run 3** passed everything, with 686 LOC and 5,382 output tokens.

All three OmegaForm runs passed `tsc --noEmit` and 13/13 browser tests, with 45 LOC each.

### Scenario B — Natural product prompt

This shorter prompt asks for *"a clean, accessible, production-ready Effect UI form"* for `Supplier` and `SaveSupplier`. It doesn't list the 12 UX rules of OmegaForm. Raw data and saved candidates: [`bench/results/2026-12-25-agent-eval-natural.json`](../bench/results/2026-12-25-agent-eval-natural.json).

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

With the natural prompt, the manual arm passed all 7 core checks on every run. It also had two kinds of problems:

- **TypeScript errors:** 2 of the 3 runs had errors on Effect UI `attrs`, 19 in total. The cause was again the inferred type of `"aria-invalid"`.
- **UX checks:** every run failed 2 of the 6. The agent put the error summary at the top of the form or outside it, not immediately before the submit button (`[ux]` check 11). While the form was saving, it used native `disabled` on the submit button instead of `aria-disabled="true"`, which lets the button keep the focus (`[ux]` check 13).

All 3 OmegaForm runs passed 13/13 checks with no TypeScript errors. The agent followed the generic example in the API reference, and the prompt didn't repeat the UX rules.

## Methodology notes and limits

- **Output and total tokens:** `codex exec` adds a system prompt of about 14k tokens, of which about 9.3k are cached. The API reference for OmegaForm adds about 418 input tokens. Output tokens drop by **91.8%–92.7%**, and total tokens for a single turn drop by **19.1%–22.8%**. We did not measure editing or maintenance over several turns.
- **Documentation in the prompt:** In the natural scenario, the two arms don't receive the same kind of example. The reference for OmegaForm shows a complete, generic `Signup` form (`AutoGen`, `Errors`, `Status`, `Attempted`). The manual prompt shows Effect UI primitives and the functions that decode a schema, but not a complete form with several sections.
- **One attempt per trial:** We evaluate the first output of the agent. The agent can't compile the code, run the tests or repair its mistakes.
- **Environment:** The agent generates code with `codex exec -s read-only` in a temporary directory. The harness checks the imports, token by token, before it runs the code. Type checks and Chromium tests run locally in Vitest with the dependencies of the repository, not in a separate VM or container.
- **Provenance and replay:** We generated the 12 published candidates with the prompts at commit `d8c9dc7`. We don't know whether the working tree had uncommitted changes at that time, so the results record `"unknown"`. After the first detailed trial of the manual arm, we expanded the shared Effect UI reference in `prompts.ts` to show `$.model`. New runs with the updated prompt may therefore give different results. We then verified all 12 candidates again with `--replay`, against the final browser suite. `--replay` validates the `candidateSha256` of each candidate before it evaluates it, and records `promptSourceCommit`, `verifiedAtCommit`, `verifiedDirty` and `harnessHashes`.
- **Scope:** The results cover one form (`Supplier`), one model (`gpt-6.3-astra`, `effort=medium`), and 3 runs per arm in each scenario. The core checks assume the layout that the benchmark asks for: radio buttons for the payout, a fieldset for each contact, and a last contact that people can remove. They don't cover every other possible layout.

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
