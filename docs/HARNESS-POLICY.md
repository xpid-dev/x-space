# Harness Policy — Project-Supplied Configuration for Generic Mechanisms

The harness is **project-agnostic across Node/Bun/TS/JS applications** and
opinionated on the JS/TS toolchain and plan/milestone workflow. Everything a
mechanism needs to know about a particular repository — check commands, gate
lists, globs, thresholds — arrives through one policy file at the workspace
root:

```text
<workspace>/harness-policy.json
```

This enforces standing rule 5 in [AGENTS.md](../AGENTS.md): *harness mechanisms
never hardcode Svelte, game, or single-project assumptions; project-specific
rules live in the declared policy.*

## Contract

- **The project supplies the policy; the harness consumes it.** Seeded from the
  project template (`starter/` here) into the workspace before the first
  session. An unrelated Node/Bun/TS/JS repository supplies its own policy and
  runs under the exact same harness code.
- **Read-only.** Harness mechanisms read the policy; they never write it.
- **Loaded once per session.** Extensions cache the policy at session start so
  mid-session edits cannot weaken enforcement. `reuseVerifiedTree` cache keys
  also include the live policy SHA-256 so any policy edit invalidates reused
  gate verdicts.
- **Absent vs. invalid (`VCRAFT-POLICY-001`).** An absent policy leaves
  policy-driven mechanisms inert (for non-policy repositories). Malformed JSON,
  non-object policies, or unsupported `schema_version` values (currently `1`)
  fail closed in `milestone-settle.ts` and `scripts/run-milestone.sh`.
- **Provenance & teardown.** `scripts/run-bench.sh` records `policySha256` and
  `docsWikiRevision` in `meta.json`. `scripts/run-with-watchdog.mjs` terminates
  surviving grandchildren in the owned detached process group on both timeout
  and normal exit.

## Extensions & Scripts Overview

> **Paths below are relative to the harness repository.** Inside the benchmark
> container they are baked at `/opt/pi-config/` and `/opt/bench-scripts/`, and the
> harness CLIs (`check-ratchet.mjs`, `probe-runtime-ux.mjs`,
> `consolidate-blockers.mjs`, `capture_screenshots.mjs`, `run-milestone.sh`,
> `run-with-watchdog.mjs`) are exposed on `PATH` via `/usr/local/bin`. The
> workspace `scripts/` directory contains only app-local helpers (`verify.sh`,
> `screenshot.mjs`, `write-version.mjs`).

| Component | Role | Policy Sections |
| --- | --- | --- |
| `pi-config/extensions/verification-loop.ts` | Fast post-edit / `turn_end` `{files}` lint feedback and targeted `relatedTestCommand` runs (silent on pass) | `verification` |
| `pi-config/extensions/boundary-guard.ts` | Pre-execution blocking of raw toolchain bypasses, exit-code-masking pipes, and `readOnlyPaths` edits; post-execution detection of out-of-band shell mutations and verify churn | `boundary` |
| `pi-config/extensions/milestone-settle.ts` | Entry guidance + ordered settle pipeline (Phase 0 orphan cleanup -> Phase 1 fast local invariants -> Phase 2 defect ratchet & hygiene -> Phase 3 heavy gates & evidence -> Phase 4 single continuation budget) | `completion`, `handoff`, `defects`, `ratchet` |
| `pi-config/extensions/loop-guard.ts` | Identical-repeat blocking (`3`)/termination (`5`), 2-call oscillation detection, 3-error edit nudges, 4-failure test-loop nudges, and 3-error unknown-tool recovery hints | — |
| `pi-config/extensions/bash-guard.ts` | Default and max per-command `bash` timeout enforcement plus hung-server recovery hint | `shell` |
| `pi-config/extensions/lsp.ts` | Policy-driven 5-tool stdio LSP client (`lsp_diagnostics`, `lsp_hover`, `lsp_definition`, `lsp_references`, `lsp_symbols`) with role-scoped `HARNESS_LSP_TOOLS` filtering and automatic `turn_end` error-diagnostic surfacing after edits | `lsp` |
| `pi-config/extensions/role-guard.ts` | Read-only / artifact-only guard and strict JSON schema validator (`code-review-v1`, `qa-v1`) for multi-role sessions (`HARNESS_ROLE` env contract) | — |
| `pi-config/extensions/subagent.ts` | Generic `run_subagent` tool for fresh-context screenshot review, noisy test triage, and research (depth-capped at 1, `readonly` default, per-call image cap of 10 via `HARNESS_SUBAGENT_MAX_IMAGES`, FIFO concurrency cap via `HARNESS_SUBAGENT_MAX_CONCURRENCY` or `subagent.maxConcurrency`, per-session call cap via `HARNESS_SUBAGENT_MAX_CALLS` or `subagent.maxCallsPerSession`, logs to `.harness/subagents/index.jsonl`) | `subagent` |
| `scripts/check-ratchet.mjs` | Monotonic quality ratchet (`check`/`update` with `initialMax`, `softFloor`, `hardMax`, `hardMin`) | `ratchet` |
| `scripts/probe-runtime-ux.mjs` | Interactive spatial DOM, occlusion, overlap, touch target, canvas health, `axe-core`, dialog `Escape`, curated filmstrip, and reload resilience prober | `runtimeProbe` |
| `scripts/consolidate-blockers.mjs` | Consolidates review/QA/probe blockers into `.harness/remediation-brief.md`, carries open blockers/advisories across milestones, surfaces `protectedConfigGlobs` diffs, and gates QA reruns | `boundary`, `workflow` |
| `scripts/run-milestone.sh` | Container-side per-milestone multi-role orchestrator (RFC → Review → Build → Probe/Review/QA → Remediation) | `workflow`, `runtimeProbe` |

## Sections

### `shell` — default per-command `bash` timeout

Consumed by `pi-config/extensions/bash-guard.ts` in both Builder and read-only
role sessions. Active even when `harness-policy.json` or `shell` is absent so
every session gets hang protection below the session idle watchdog.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | Set `false` to disable timeout injection and recovery hints. |
| `defaultTimeoutSeconds` | number | `600` | Injected when a `bash` call omits `timeout` or supplies a non-positive/non-finite value (min `10`). |
| `maxTimeoutSeconds` | number | `1200` | Upper bound enforced on explicit `bash` timeouts (always `>= defaultTimeoutSeconds`). |

### `subagent` — isolated worker limits

Consumed by `pi-config/extensions/subagent.ts`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `maxConcurrency` | number | `0` (unlimited) | FIFO cap on concurrent `run_subagent` child processes (`HARNESS_SUBAGENT_MAX_CONCURRENCY` overrides). |
| `maxCallsPerSession` | number | `0` (unlimited) | Per-session cap on `run_subagent` calls to prevent runaway fan-out (`HARNESS_SUBAGENT_MAX_CALLS` overrides). |

### `verification` — fast post-edit check feedback

Consumed by `pi-config/extensions/verification-loop.ts`. Runs `command` after
successful `edit`/`write` calls matching `watch` (batched once at `turn_end`
when `trigger: "turn_end"`), writes full output to `logPath`, and stays
completely silent on exit `0` — emitting only an ANSI-stripped failure tail on
non-zero exit. Static architecture, purity, and test-determinism checks live in
the repository's own linter config (e.g. `eslint.config.js` + `biome.json`),
and fast project-wide invariants like `check-ratchet.mjs check .` can be
chained at the end of `command` so ceiling violations surface on the edit turn
instead of waiting for `milestone-settle`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `command` | string | — | Shell command run after watched edits. Supports `{files}` (deduplicated turn paths at `turn_end`) or `{file}` (per edit). |
| `timeoutSeconds` | number | `300` | Hang-killer for one check run. |
| `watch` | string[] | all edits | Workspace-relative globs (`**`, `**/`, `*`, `?`, `{a,b}`). |
| `trigger` | `"edit" \| "turn_end"` | `"edit"` | `"turn_end"` batches watched edits in a turn and runs once at `turn_end` (emitting a `verification-loop` custom message only on failure). |
| `relatedTestCommand` | string | none | Optional targeted test command containing `{file}` (run on edited files matching `relatedTestInclude`; silent on exit 0). |
| `relatedTestInclude` | string[] | `**/*.test.*`, `**/*.spec.*` | Globs selecting which edited files trigger `relatedTestCommand`. |
| `logPath` | string | `.harness/verification.log` | Workspace-relative path for the full check output. |

### `boundary` — workflow boundary guard

Consumed by `pi-config/extensions/boundary-guard.ts`:

- **Pre-execution blocks (`tool_call`):** blocks Builder `edit`/`write` calls to
  `readOnlyPaths`, blocks `bash` commands matching `bypassPatterns` (unless the
  stage invokes `checkCommand`), and blocks `bash` commands piping
  `checkCommand`, `verifyCommand`, or `maskedPipeCommands` without
  `set -o pipefail`.
- **Post-execution ground-truth checks (`tool_result`):** snapshots `sourceGlobs`
  and `readOnlyPaths` in a single workspace walk to flag direct shell source
  mutations (exempting `allowMutatingPatterns` and deletions), shell
  modifications/deletions of `readOnlyPaths`, and repeated `verifyCommand` churn
  without a commit.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `sourceGlobs` | string[] | none | Globs of protected source files. |
| `readOnlyPaths` | string[] | none | Globs of harness-owned read-only paths (including `.harness/**`) blocked from Builder `edit`/`write` calls and flagged on shell mutation/deletion. |
| `protectedConfigGlobs` | string[] | none | Globs of verification/lint/type/test config files whose changes in `BASE..HEAD` are deterministically surfaced in the `code-review` prompt. |
| `checkCommand` | string | none | Blessed check command; exempted from raw-bypass blocks and checked for masked pipes. |
| `verifyCommand` | string | none | Blessed full verify command; checked for masked pipes and verify churn. |
| `maskedPipeCommands` | string[] | none | Additional commands blocked when piped without `set -o pipefail`. |
| `bypassPatterns` | string[] (regex) | none | Raw-toolchain patterns blocked per command segment. |
| `allowMutatingPatterns` | string[] (regex) | built-in formatter/git-restore defaults | Commands permitted to touch `sourceGlobs` directly. |
| `maxVerifyWithoutCommit` | number | `3` | Nudges when `verifyCommand` runs this many times without a new commit (`0` disables). |
| `maxFlags` | number | `5` | Cap on flags appended to one tool result. |
| `logPath` | string | `.harness/boundary.log` | Append-only flag log. |

### `completion`, `handoff`, `defects` — unified milestone settle

Consumed by `pi-config/extensions/milestone-settle.ts` with **one ordered
pipeline** and **one shared continuation budget** (`flagPath` default
`.harness/settle-flagged.json`). Errored or aborted runs exit immediately without
running settle checks.

1. **Entry injection (`before_agent_start`):** delivers prior `handoff.path`
   content, `defects` registry checks, active `ratchet` ceilings, pre-code
   `.harness/rfc.md` / `.harness/rfc-review.md`, and carried-over
   `.harness/open-blockers.json` / `.harness/open-advisories.json`.
2. **Phase 0 — Orphan cleanup:** best-effort `pkill -f` on explicit
   `completion.orphanProcessPatterns` (e.g. leaked `vite preview` servers).
3. **Phase 1 — Instant local invariants (fail-fast):** checks `handoff.path`
   presence, non-emptiness, and freshness (mtime + SHA-256 hash against session
   start), plus `completion.requireCleanTree` (`git status --porcelain`).
4. **Phase 2 — Defect ratchet & hygiene:** re-parses `defects.registry`
   (malformed JSON, deleted/altered baseline entries, exceeding
   `defects.maxEntries`, or newly added checks matching
   `defects.forbidCheckPatterns` are violations) and runs non-duplicate defect
   checks with bounded concurrency.
5. **Phase 3 — Heavy gates & evidence:** runs `completion.gates` in order
   (stopping at first failure) — reusing gates or declared defect checks whose
   exact bare command already exited `0` on the identical workspace git tree +
   policy hash when `completion.reuseVerifiedTree` is `true` — and verifies
   `completion.evidence` files exist (and, when `completion.evidenceWatch` is
   configured, are no older than the newest modified watched file).

Key fields:

- `completion`: `gates` (`string[]`), `timeoutSeconds` (`900`), `requireCleanTree` (`true`), `reuseVerifiedTree` (`true`), `evidence` (`string[]`), `evidenceWatch` (`string[]`), `orphanProcessPatterns` (`string[]`), `maxContinuations` (`2`), `logPath` (`.harness/completion-gates.log`), `flagPath` (`.harness/settle-flagged.json`).
- `handoff`: `path` (`string`), `maxChars` (`4000`), `maxContinuations` (`2`), `flagPath` (`.harness/settle-flagged.json`).
- `defects`: `registry` (`string`), `timeoutSeconds` (`300`), `maxInjectEntries` (`10`), `maxEntries` (`0` = uncapped), `forbidCheckPatterns` (`string[]`), `maxConcurrency` (`4`), `maxContinuations` (`2`), `flagPath` (`.harness/settle-flagged.json`).

### `ratchet` — monotonic quality ceilings

Consumed by `scripts/check-ratchet.mjs` (`check` / `update`),
`scripts/run-milestone.sh` (tightens baseline after green milestones), and
`pi-config/extensions/milestone-settle.ts` (injects active ceilings on Builder
entry). Metrics can only stay the same or improve over time.

Fields: `baselinePath` (`.harness/ratchet-baseline.json`) and `metrics`
(`{id, kind, direction?, initialMax?, softFloor?, hardMax?, hardMin?, include?, exclude?, codePatterns?, rawPatterns?, patterns?, stripComments?, command?, regex?, group?, missingValue?, timeoutSeconds?}[]`).
Supported `kind` values: `code-pattern-count`, `max-file-lines`,
`command-number-match`.

### `runtimeProbe` — interactive & spatial runtime UX prober

Consumed by `scripts/probe-runtime-ux.mjs` and `scripts/run-milestone.sh`.
Boots the app on an ephemeral localhost port (killing the process group on
exit), audits horizontal overflow, clipped text, offscreen/overlapping/occluded
controls, touch targets on touch viewports, canvas health (`isBlank` and
`isCollapsed`), `axe-core` accessibility violations, and dialog `Escape`
dismissal across exploratory clicks, optional policy-declared `flows`, and
reload checks. Emits `report.json` (including canonical `hardFailureItems`) and
`summary.md`; with `--fail-on-hard` it prints deduplicated hard-failure lines to
stderr and exits `1` so Builder / `milestone-settle` can gate on it directly
using a Builder-owned output directory (e.g. `.harness/builder-probe`, keeping
`.harness/qa-probe` read-only for QA).

Fields: `buildCommand`, `serveCommand` (supports `{port}`), `readyPath` (`"/"`),
`viewports`, `minTouchTargetPx` (`44`), `maxActionsPerViewport` (`6`),
`maxFilmstripPerViewport` (`3`, keeping 3-viewport filmstrips within one
`<= 10`-image subagent batch; `0` = unlimited),
`blockingChecks` (optional subset of `["a11y", "undersizedTouch", "overlap", "dialogEscapeBlocked", "collapsedCanvas"]`),
`maxOverlapRatio` (`0.25`),
`accessibility` (`{ enabled?, impactLevels?, mode?: "signal" | "blocking", checkDialogEscape? }`),
`flows` (`{ name, steps: { clickSelector?, clickText?, excludeText?, waitForSelector?, audit? }[] }[]`),
`entryButtonPattern`, `entryButtonExcludePattern`, `outDir` (`.harness/qa-probe`),
`timeoutSeconds` (`180`).

### `workflow` — per-milestone multi-role engineering loop

Consumed by `scripts/run-milestone.sh` (disabled cleanly when absent or when
`--skip-roles` / `BENCH_SKIP_ROLES=1` is passed). Runs fresh-context sessions
using `pi-config/extensions/role-guard.ts` and `pi-config/roles/*.md`:

1. **RFC + Skeptical Review** (`rfcReview`): writes `.harness/rfc.md` and
   `.harness/rfc-review.md`, injected into Builder on entry (up to
   `workflow.rfcReview.maxInjectChars`, default `12000` characters per file).
2. **Builder**: full extensions + verification/boundary/settle guards.
3. **Runtime Probe + Blind Code Review + Exploratory QA** (`codeReview`, `qa`):
   emits `.harness/qa-probe/`, `.harness/review.json`, and
   `.harness/qa-report.json`.
4. **Bounded Remediation** (`remediation`, `maxRounds` default `1`): fixes any
   consolidated blocking findings via `.harness/remediation-brief.md` and
   re-verifies before finalizing the milestone. Remaining blockers carry forward
   in `.harness/open-blockers.json`; non-blocking `minor` QA notes carry forward
   in `.harness/open-advisories.json` (both read-only for Builders).

Each role section accepts `{ enabled: boolean, timeoutSeconds?: number, idleTimeoutSeconds?: number, forbidCommandPatterns?: string[] }`
(plus `maxRounds` on `remediation` and `watch` on `qa`). `code-review` and `qa`
artifacts are validated strictly against `code-review-v1` / `qa-v1`.
`workflow.continueRolesOnTimeout` (default `true`) allows post-build roles and
remediation to recover a timed-out Builder (`124`) with buildable changes.

### `lsp` — policy-driven 5-tool Language Server client

Consumed by `pi-config/extensions/lsp.ts` (disabled cleanly when absent).
Exposes five flat-argument tools (`lsp_diagnostics`, `lsp_hover`,
`lsp_definition`, `lsp_references`, `lsp_symbols`) with 1-indexed `line`/`col`
coordinates, lazy stdio startup, `didOpen`/`didChange` syncing, bounded
responses, and clean `session_shutdown` teardown. When `autoDiagnostics` is
enabled (default `true`), `lsp.ts` also tracks successful `edit`/`write` calls
to files matching a configured server extension and automatically queries the
warm language server at `turn_end`, emitting an `lsp-diagnostics` custom
message only when error-severity diagnostics are found (silent when clean or
unavailable). `HARNESS_LSP_TOOLS` selects a comma-separated subset (or `"none"`
to disable registration and auto-diagnostics).

Fields: `timeoutSeconds` (`20`), `maxItems` (`40`), `maxChars` (`12000`),
`diagnosticsWaitMs` (`1200`), `autoDiagnostics` (`true`),
`autoDiagnosticsMaxFiles` (`5`), and `servers`
(`{ id, extensions, command, args? }[]`).

### `.harness/` workspace directory

Runtime logs, flags, review screenshots (`.harness/review/`), temporary scratch
scripts (`.harness/scratch/`), and `handoff.md` live under `.harness/`
(gitignored and excluded from linters). `scripts/run-milestone.sh` clears
per-milestone flags/logs, `.harness/review/`, and `.harness/scratch/` before
each milestone while preserving `.harness/handoff.md`, surfaces
`settle-flagged.json`, `boundary.log`, `handoff.md`, and role/probe artifacts
into `milestones/mN/`, and strips `.harness/` before finalizing
`runs/<run>/app/`.
