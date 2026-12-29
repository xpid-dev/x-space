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
> harness CLIs (`check-test-determinism.mjs`, `check-arch-boundaries.mjs`,
> `check-ratchet.mjs`, `probe-runtime-ux.mjs`, `collect-garden.mjs`,
> `run-probes.sh`, `run-milestone.sh`, `run-with-watchdog.mjs`) are exposed on
> `PATH` via `/usr/local/bin`. The workspace `scripts/` directory contains only
> app-local helpers (`verify.sh`, `screenshot.mjs`, `write-version.mjs`); do not
> run `node scripts/check-ratchet.mjs` there — invoke `check-ratchet.mjs` directly.

| Component | Role | Policy Sections |
| --- | --- | --- |
| `pi-config/extensions/verification-loop.ts` | Fast post-edit check diffing (deduplicated on burst edits), in-run test-determinism, optional targeted test runs | `verification`, `tests` |
| `pi-config/extensions/boundary-guard.ts` | Ground-truth out-of-band source mutation (created/modified), raw toolchain bypass, and exit-code-masking pipe flags | `boundary` |
| `pi-config/extensions/milestone-settle.ts` | Entry guidance + ordered settle pipeline (Phase 0 orphan cleanup -> Phase 1 fast local invariants -> Phase 2 defect ratchet -> Phase 3 heavy gates/evidence/blocking metrics -> Phase 4 single continuation budget) | `completion`, `handoff`, `defects`, `garden` (blocking) |
| `pi-config/extensions/loop-guard.ts` | Identical-repeat blocking/termination, 2-call oscillation detection, 3-error edit nudges, 4-failure test-loop nudges, and 3-error unknown-tool recovery hints | — |
| `pi-config/extensions/bash-guard.ts` | Default and max per-command `bash` timeout enforcement plus hung-server recovery hint | `shell` |
| `pi-config/extensions/lsp.ts` | Policy-driven 5-tool stdio LSP client (`lsp_diagnostics`, `lsp_hover`, `lsp_definition`, `lsp_references`, `lsp_symbols`) with role-scoped `HARNESS_LSP_TOOLS` filtering | `lsp` |
| `pi-config/extensions/role-guard.ts` | Read-only / artifact-only guard for multi-role sessions (`HARNESS_ROLE` env contract) | — |
| `pi-config/extensions/subagent.ts` | Generic `run_subagent` tool for fresh-context screenshot review, noisy test triage, and research (depth-capped at 1, `readonly` default, per-call image cap of 10 via `HARNESS_SUBAGENT_MAX_IMAGES`, FIFO concurrency cap via `HARNESS_SUBAGENT_MAX_CONCURRENCY` or `subagent.maxConcurrency`, timeout measured after slot acquisition, logs to `.harness/subagents/index.jsonl`) | `subagent` |
| `scripts/check-test-determinism.mjs` | Comment/string-aware JS/TS test determinism scanner (`determinism-ignore` supported) | `tests` |
| `scripts/check-arch-boundaries.mjs` | Import, relative-path, global, and SFC-aware pattern boundary checker (`arch-ignore` supported) | `architecture` |
| `scripts/check-ratchet.mjs` | Monotonic quality ratchet (`check`/`update` with `initialMax` and `softFloor`) | `ratchet` |
| `scripts/probe-runtime-ux.mjs` | Interactive spatial DOM, canvas liveness, filmstrip, and reload resilience prober | `runtimeProbe` |
| `scripts/run-milestone.sh` | Container-side per-milestone multi-role orchestrator (RFC → Review → Build → Probe/Review/QA → Remediation) | `workflow`, `runtimeProbe` |
| `scripts/collect-garden.mjs` | Post-milestone churn, marker delta (vs. base commit), and metric collector | `garden` |
| `scripts/run-probes.sh` | Objective post-milestone probe runner and artifact bundler (runs in workspace cwd) | `probes` |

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

When a `bash` tool call errors with a timeout message, `bash-guard` appends a
recovery hint reminding the agent to detach spawned servers, close inherited
stdio pipes, and kill child process groups before exiting.

### `verification` — fast post-edit check feedback

Consumed by `pi-config/extensions/verification-loop.ts`. After every successful
`edit`/`write` (`!isError`) matching `watch`, runs `command` (debounced and
serialized; burst edits report the check summary once on the last edit), strips
ANSI codes and volatile summary/timing lines, diffs against the previous run,
and appends **only newly introduced lines**. When `quietWhenClean` is `true` and
no new or resolved lines appear on a passing run, nothing is appended to keep
context clean.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `command` | string | — | Shell command run after watched edits. |
| `timeoutSeconds` | number | `300` | Hang-killer for one check run. |
| `watch` | string[] | all edits | Workspace-relative globs (`**`, `**/`, `*`, `?`, `{a,b}`). |
| `trigger` | `"edit" \| "turn_end"` | `"edit"` | `"edit"` runs after each watched edit (debounced); `"turn_end"` batches watched edits in a turn and runs once at `turn_end` (returning a `custom_message` when output changes). |
| `maxNewErrors` | number | `20` | Cap on newly introduced lines appended to a tool result; full output goes to `logPath`. |
| `debounceMs` | number | `150` | Coalescing window for burst edits. |
| `quietWhenClean` | boolean | `true` | Suppress tool-result banner when exit is 0 with zero diff. |
| `relatedTestCommand` | string | none | Optional targeted test command containing `{file}` (run on edited files matching `relatedTestInclude`; silent on exit 0). |
| `relatedTestInclude` | string[] | `tests.include` | Globs selecting which edited files trigger `relatedTestCommand` (lets projects run fast unit tests without triggering full browser E2E suites). |
| `logPath` | string | `.harness/verification.log` | Workspace-relative path for the full check output. |

When `verification.command` contains `{file}`, it runs per watched edited file with `{file}` shell-quoted and reports output only on non-zero exit (skipping project-wide baseline diffing). When it contains `{files}` with `trigger: "turn_end"`, watched edited files in the turn are deduplicated, filtered to existing paths, shell-quoted as a space-separated list, and checked once at `turn_end` (silent on exit 0; emits a `verification-loop` custom message on failure).

### `tests` — deterministic-test enforcement

Consumed by `scripts/check-test-determinism.mjs` (standalone CLI and settle
gate) and `pi-config/extensions/verification-loop.ts` (immediate in-run feedback
on test-file edits, with zero debounce sleep). The Node scanner strips `//` and
`/* */` comments and string literals (while still scanning `${...}` template
expressions), honors `// determinism-ignore` directives, and prunes
`node_modules`/`.git`/build artifacts before descending.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `include` | string[] | `**/*.test.*`, `**/*.spec.*` | Globs selecting test files. |
| `forbidden` | `{pattern, message}[]` | — | Line-oriented regexes checked against stripped code lines. |
| `syncPrimitive` | string | none | Declared synchronization primitive appended to every violation. |
| `command` | string | none | In-run determinism command (e.g. `check-test-determinism.mjs .`). |
| `timeoutSeconds` | number | `60` | Hang-killer for one in-run check. |
| `maxViolations` | number | `20` | Cap on new violation lines appended to a tool result. |
| `logPath` | string | `.harness/test-determinism.log` | Latest in-run output log. |

### `boundary` — workflow boundary guard

Consumed by `pi-config/extensions/boundary-guard.ts`. Flags three classes of
shell bypasses on `bash` tool calls:

- **Out-of-band source mutations:** snapshots `sourceGlobs` at `tool_call` and
  diffs at `tool_result` to detect created or modified files (catching
  redirections, `node -e`, `python3 -c`, `sed -i`, etc., with zero false
  positives on reads like `grep ... 2>/dev/null` or `git diff > /tmp/...`, and
  exempting pure file deletions such as `rm` since `edit`/`write` cannot remove
  files). Commands matching `allowMutatingPatterns` (formatters, codegen, `git
  restore`) are exempted.
- **Raw toolchain runs:** command segments matching `bypassPatterns` when that
  segment is not invoking `checkCommand`.
- **Exit-code-masking pipes:** piping `checkCommand` or `verifyCommand` into
  another stage (e.g. `| head`, `| tail`) without `set -o pipefail`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `sourceGlobs` | string[] | none | Globs of protected source files. |
| `readOnlyPaths` | string[] | none | Globs of harness-owned read-only paths (including `.harness/**`) blocked from Builder `edit`/`write` calls and flagged on shell mutation/deletion. |
| `protectedConfigGlobs` | string[] | none | Globs of verification/lint/type/test config files whose changes in `BASE..HEAD` are deterministically surfaced in the `code-review` prompt. |
| `checkCommand` | string | none | Blessed check command; exempted from raw-bypass flags and checked for masked pipes. |
| `verifyCommand` | string | none | Blessed full verify command; checked for masked pipes. |
| `bypassPatterns` | string[] (regex) | none | Raw-toolchain patterns to flag per command segment. |
| `allowMutatingPatterns` | string[] (regex) | built-in formatter/git-restore defaults | Commands permitted to touch `sourceGlobs` directly. |
| `maxVerifyWithoutCommit` | number | `3` | Nudges when `verifyCommand` runs this many times without a new commit (`0` disables). |
| `maxFlags` | number | `5` | Cap on flags appended to one tool result. |
| `logPath` | string | `.harness/boundary.log` | Append-only flag log. |

### `completion`, `handoff`, `defects`, `garden` (blocking) — unified milestone settle

Consumed by `pi-config/extensions/milestone-settle.ts` with **one ordered
pipeline** and **one shared continuation budget** (`flagPath` default
`.harness/settle-flagged.json`). Errored or aborted runs exit immediately without
running settle checks.

1. **Entry injection (`before_agent_start`):** delivers prior `handoff.path`
   content (or Session 1 creation instructions when absent) plus any `defects`
   registry checks once per session.
2. **Phase 0 — Orphan cleanup:** best-effort `pkill -f` on explicit
   `completion.orphanProcessPatterns` (e.g. leaked `vite preview` servers).
3. **Phase 1 — Instant local invariants (fail-fast):** checks `handoff.path`
   presence, non-emptiness, and freshness (mtime + SHA-256 hash against session
   start), plus `completion.requireCleanTree` (`git status --porcelain`). If
   any Phase 1 invariant fails, settle stops and requests continuation **without
   running heavy gates**.
4. **Phase 2 — Defect ratchet:** re-parses `defects.registry` (malformed JSON or
   deleted/altered baseline entries are violations, never silent disables) and
   runs non-duplicate defect checks.
5. **Phase 3 — Heavy gates, evidence, & blocking metrics:** runs
   `completion.gates` in order (stopping at first failure) — skipping gates
   whose exact bare command already exited `0` during the session on the
   identical workspace git tree hash when `completion.reuseVerifiedTree` is
   `true` — verifies `completion.evidence` files exist, and runs
   `garden.metrics` where `mode === "blocking"`.

Key fields across these sections:

- `completion`: `gates` (`string[]`), `timeoutSeconds` (`900`), `requireCleanTree` (`true`), `reuseVerifiedTree` (`true`), `evidence` (`string[]`), `orphanProcessPatterns` (`string[]`), `maxContinuations` (`2`), `logPath` (`.harness/completion-gates.log`), `flagPath` (`.harness/settle-flagged.json`).
- `handoff`: `path` (`string`), `maxChars` (`4000`, with concise structured guidance: key files, invariants/gotchas, test seams, next starting points), `maxContinuations` (`2`), `flagPath` (`.harness/settle-flagged.json`).
- `defects`: `registry` (`string`), `timeoutSeconds` (`300`), `maxInjectEntries` (`10`), `maxConcurrency` (`4`, bounded parallel execution of deduplicated checks; checks whose exact command already passed on the current git tree hash are reused when `completion.reuseVerifiedTree` is `true`), `maxContinuations` (`2`), `flagPath` (`.harness/settle-flagged.json`).
- `garden`: `include` (`string[]`), `markers` (`["TODO", "FIXME", "HACK"]`), `churn` (`true`), `metrics` (`{name, command, mode}[]` where `mode` is `"signal"` or `"blocking"`), `timeoutSeconds` (`120`). Post-milestone telemetry (`churn`, `markers` with `baselineTotal` and `delta`, and all `metrics`) is collected outside the agent loop by `scripts/collect-garden.mjs`.

### `architecture` — live architectural boundary enforcement

Consumed by `scripts/check-arch-boundaries.mjs` (standalone CLI and settle
gate) and `pi-config/extensions/verification-loop.ts` (in-run diffed feedback
on watched edits). Resolves relative imports (`./`, `../`) against the
importing file to workspace-relative POSIX paths so `forbidImports` matches
both package specifiers and internal directories. For SFC/HTML files,
extracts `<script>` blocks for import/global checks and strips HTML + JS
comments for pattern checks. Supports `// arch-ignore` and `<!-- arch-ignore -->`.

Fields: `command`, `watch` (`["src/**"]`), `timeoutSeconds` (`60`),
`maxViolations` (`20`), `logPath` (`.harness/arch-boundaries.log`), and
`rules` (`{id, description?, from, exclude?, forbidImports?, forbidGlobals?, forbidPatterns?}[]`).

### `ratchet` — monotonic quality ceilings

Consumed by `scripts/check-ratchet.mjs` (`check` / `update`),
`scripts/run-milestone.sh` (tightens baseline after green milestones), and
`pi-config/extensions/milestone-settle.ts` (injects active ceilings on Builder
entry). Metrics can only stay the same or improve over time.

Fields: `baselinePath` (`.harness/ratchet-baseline.json`) and `metrics`
(`{id, kind, direction?, initialMax?, softFloor?, hardMax?, hardMin?, include?, exclude?, codePatterns?, rawPatterns?, patterns?, stripComments?, command?, regex?, group?, missingValue?, timeoutSeconds?}[]`).
`hardMax` (for `direction: "lte"`) and `hardMin` (for `direction: "gte"`) cap
both the evaluated ceiling and stored baseline so an oversized initial file
cannot grandfather a permanently lax limit above `hardMax`.
Supported `kind` values: `code-pattern-count`, `max-file-lines`,
`command-number-match`.

### `runtimeProbe` — interactive & spatial runtime UX prober

Consumed by `scripts/probe-runtime-ux.mjs` and `scripts/run-milestone.sh`.
Boots the app on an ephemeral localhost port (preserving inherited `PATH` and
killing the process group on exit), audits horizontal overflow, clipped text,
offscreen/overlapping controls, touch targets on touch viewports, and canvas
health (`isBlank` and `isCollapsed` intrinsic-default `<=305x155` canvases inside
larger containers) across multi-step exploratory filmstrips (skipping
already-active toggles/radios/tabs to avoid false-positive `deadControl`
advisories), optional policy-declared `flows`, and reload checks. Emits
`report.json` and `summary.md`.

Fields: `buildCommand`, `serveCommand` (supports `{port}`), `readyPath` (`"/"`),
`viewports`, `minTouchTargetPx` (`44`), `maxActionsPerViewport` (`6`),
`blockingChecks` (optional subset of `["a11y", "undersizedTouch", "overlap", "dialogEscapeBlocked"]` promoting those categories from advisory signals to hard probe failures and remediation blockers),
`maxOverlapRatio` (default `0.25`, minimum `overlapRatio` required for `"overlap"` blocking checks),
`accessibility` (`{ enabled?, impactLevels?, mode?: "signal" | "blocking", checkDialogEscape? }` — injects `axe-core` and checks post-flow dialog `Escape` dismissal; defaults to advisory `"signal"` mode),
`flows` (`{ name, steps: { clickSelector?, clickText?, excludeText?, waitForSelector?, audit? }[] }[]`),
`entryButtonPattern`, `entryButtonExcludePattern`, `outDir` (`.harness/qa-probe`),
`timeoutSeconds` (`180`).

### `workflow` — per-milestone multi-role engineering loop

Consumed by `scripts/run-milestone.sh` (disabled cleanly when absent or when
`--skip-roles` / `BENCH_SKIP_ROLES=1` is passed). Runs fresh-context sessions
using `pi-config/extensions/role-guard.ts` and `pi-config/roles/*.md`:

1. **RFC + Skeptical Review** (`rfcReview`): writes `.harness/rfc.md` and
   `.harness/rfc-review.md`, injected into the Builder session on entry (up to
   `workflow.rfcReview.maxInjectChars`, default `12000` characters per file).
2. **Builder**: full V3 extensions + verification/boundary/settle guards.
3. **Runtime Probe + Blind Code Review + Exploratory QA** (`codeReview`, `qa`):
   emits `.harness/qa-probe/`, `.harness/review.json`, and
   `.harness/qa-report.json`.
4. **Bounded Remediation** (`remediation`, `maxRounds` default `1`): fixes any
   consolidated blocking findings via `.harness/remediation-brief.md` and
   re-verifies before finalizing the milestone. Any blocking findings still
   remaining when remediation rounds end are persisted in
   `.harness/open-blockers.json` and carried into the next milestone's
   Builder, Code Review, and QA sessions until cleared; non-blocking `minor`
   QA polish notes are likewise persisted in `.harness/open-advisories.json`
   (read-only for Builders) and injected into the next milestone's RFC and
   Builder entry context.

Each role section accepts `{ enabled: boolean, timeoutSeconds?: number, idleTimeoutSeconds?: number, forbidCommandPatterns?: string[] }`
(plus `maxRounds` on `remediation`). `forbidCommandPatterns` blocks matching `bash`
calls in that read-only role via `role-guard.ts` (for example, keeping
`code-review` off Playwright E2E and `vite preview`). `code-review` and `qa`
artifacts are validated strictly against `code-review-v1` / `qa-v1`
(`schema_version: 1`, exact `head_sha`, `verdict` including `"inconclusive"`,
nested `findings`/`defects`, `coverage`, and `additionalProperties: false`).
`workflow.continueRolesOnTimeout` (boolean,
default `true`) allows post-build roles and remediation to run when Builder exits
`124` (timeout) with buildable workspace changes; if blocking issues reach `0`
and final checks pass, `roles.json` records `recoveredFromTimeout: true` and
the milestone succeeds cleanly. Builder exits of `0` with zero workspace diff
are flagged via `builderZeroDiff: true`. By default, role and Builder sessions run
under `scripts/run-with-watchdog.mjs` with a large hard wall-clock ceiling
(`timeoutSeconds`: `10800` / 3h) and an activity-based idle timeout
(`idleTimeoutSeconds`: `1800` / 30m) watching the session transcript and output
log so slow shared-hardware runs and compactions continue uninterrupted while
truly stuck runs terminate cleanly.

### `lsp` — policy-driven 5-tool Language Server client

Consumed by `pi-config/extensions/lsp.ts` (disabled cleanly when absent).
Exposes five flat-argument tools (`lsp_diagnostics`, `lsp_hover`,
`lsp_definition`, `lsp_references`, `lsp_symbols`) with 1-indexed `line`/`col`
coordinates, lazy stdio server startup, `didOpen`/`didChange` syncing, bounded
responses, and clean `session_shutdown` teardown. `HARNESS_LSP_TOOLS` selects a
comma-separated subset (or `"none"` to disable registration).

Fields: `timeoutSeconds` (`20`), `maxItems` (`40`), `maxChars` (`12000`),
`diagnosticsWaitMs` (`1200`), and `servers` (`{ id, extensions, command, args? }[]`).

### `probes` — objective post-milestone evidence

Consumed by `scripts/run-probes.sh`, which resolves `WORKSPACE` and `OUT_DIR` to
absolute paths and executes each declared probe with `cwd == $WORKSPACE`,
passing `HARNESS_WORKSPACE` and `HARNESS_PROBE_OUT`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `name` | string | — | Probe identity (sanitized for filenames). |
| `command` | string | — | Single-line shell command run via `bash -lc`. |
| `timeoutSeconds` | number | `300` | Hang-killer; timeouts record non-zero exit. |
| `artifacts` | string[] | none | Additional workspace-relative paths copied into the probe artifact directory. |

### `.harness/` workspace directory

Runtime logs, flags, temporary workspace scratch scripts (`.harness/scratch/`),
and `handoff.md` live under `.harness/` (gitignored and excluded from linters).
`scripts/run-milestone.sh` clears per-milestone flags/logs and `.harness/scratch/`
before each milestone while preserving `.harness/handoff.md`, surfaces
`settle-flagged.json`, `boundary.log`, `handoff.md`, `garden.json`, and
`evidence/` into `milestones/mN/`, and strips `.harness/` before finalizing
`runs/<run>/app/`.
