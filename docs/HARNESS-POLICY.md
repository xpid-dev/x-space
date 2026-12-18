# Harness Policy — Project-Supplied Configuration for Generic Mechanisms

The harness ships **generic mechanisms**; it holds no knowledge of any
particular project. Everything a mechanism needs to know about a project —
check commands, gate lists, globs, thresholds — arrives through one small
policy file the project supplies at its workspace root:

```text
<workspace>/harness-policy.json
```

This is the enforcement of the standing rule in [AGENTS.md](../AGENTS.md)
("Rules for iterating and releasing the harness", rule 5): *harness
improvements are always project-agnostic; project knowledge lives in a
declared policy the harness consumes, never hardcoded into harness code.*

## Contract

- **The project supplies the policy; the harness consumes it.** The file is
  seeded from the project template (for this benchmark, `starter/`) into the
  workspace before the first session. A different repository run under the
  same harness supplies its own policy — the harness code does not change.
- **Read-only.** Harness mechanisms read the policy; they never write it.
- **Loaded once per session.** Extensions load and cache the policy at
  session start, so mid-session edits to the policy file cannot change
  enforcement for the running session.
- **Missing or invalid policy disables mechanisms.** No policy file (or an
  invalid one) means the mechanisms that need it stay off and log why. The
  harness never guesses project values and never crashes a session over
  configuration.
- **Portability test.** The same harness code, run against an unrelated
  repository with its own policy, must enforce identically with zero
  harness-code changes.

## Sections

### `verification` — harness-owned check feedback

Consumed by `pi-config/extensions/verification-loop.ts`. After every
`edit`/`write` of a file inside `watch`, the harness runs `command` itself,
diffs the output against the previous run (line multiset), and appends only
newly introduced lines to the tool result. Full output is written to
`logPath` for the agent and post-hoc analysis. Because the harness runs the
command, the feedback is immune to the agent piping output through
`head`/`tail` and masking the exit code.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `command` | string | — (required) | Shell command run after watched edits. A nonzero exit is a normal result — check tools report findings that way. |
| `timeoutSeconds` | number | `300` | Hang-killer for one check run; a timeout reports "no verdict this round" and never blocks the agent. |
| `watch` | string[] | all edits | Glob patterns (workspace-relative; `**`, `*`, `?`, `{a,b}`) selecting which edited files trigger a check. |
| `maxNewErrors` | number | `20` | Cap on newly introduced lines appended to a tool result; the rest stay in `logPath`. |
| `debounceMs` | number | `1500` | Coalescing window: parallel/bursty edits share one check run. |
| `logPath` | string | `.harness/verification.log` | Workspace-relative path for the full check output. |

Example (this project):

```json
{
	"verification": {
		"command": "npm run check",
		"timeoutSeconds": 300,
		"watch": ["src/**"],
		"maxNewErrors": 20,
		"debounceMs": 1500,
		"logPath": ".harness/verification.log"
	}
}
```

### `boundary` — guard the workflow boundary

Consumed by `pi-config/extensions/boundary-guard.ts`. Shell commands that
bypass the project's own tooling are flagged (a warning appended to the tool
result plus a line in the boundary log — flagging, not blocking):

- **source writes** — a command carrying a write indicator (redirection, `tee`,
  `sed -i`, `cp`, `mv`, `touch`, `rm`) that also touches a path inside the
  policy's `sourceGlobs`. Source edits belong to the edit/write tools so the
  harness can verify them. Reads are never flagged, and a touched path must
  match a source glob to be flagged, so the heuristic cannot fire outside the
  protected tree.
- **raw toolchain runs** — a command matching one of the policy's
  `bypassPatterns` (the project's raw compiler/linter invocations) when the
  command is not the project's configured `checkCommand`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `sourceGlobs` | string[] | none | Globs of the protected source tree; shell writes into them are flagged. Absent disables write detection. |
| `checkCommand` | string | none | The project's configured check; named in the bypass message, and running it is never a bypass. |
| `bypassPatterns` | string[] (regex) | none | Raw-toolchain command shapes to flag; invalid patterns disable that entry only. |
| `maxFlags` | number | `5` | Cap on flags appended to one tool result (all flags are logged). |
| `logPath` | string | `.harness/boundary.log` | Append-only flag log; `run-bench.sh` copies it into the milestone bundle. |

### `completion` — completion enforcement

Consumed by `pi-config/extensions/completion-guard.ts`. At the settle
boundary (the moment the agent declares itself finished) the harness runs the
project's gate commands itself, checks the working tree and the declared
evidence files, and on any violation sends the agent back to work with the
reason. The agent cannot declare a milestone done while gates are red, the
tree is dirty, or evidence is missing.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `gates` | string[] | — (required) | Shell commands run in order at settle; the first failure stops the check (like the project's own verify pipeline). All must exit 0. |
| `timeoutSeconds` | number | `900` | Per-gate hang-killer; a timeout counts as a violation. |
| `requireCleanTree` | boolean | `true` | When true, `git status --porcelain` must be empty (skipped when the workspace is not a git repository). |
| `evidence` | string[] | none | Workspace-relative paths that must exist at settle (objective artifacts, not self-report). |
| `maxContinuations` | number | `2` | Bounded continuations on a premature/red stop; after the limit the harness stops, writes `flagPath`, and records why in the session. |
| `logPath` | string | `.harness/completion-gates.log` | Workspace-relative path for the latest gate output. |
| `flagPath` | string | `.harness/completion-flagged.json` | Where the exhausted-budget flag is written; `run-bench.sh` copies it into the milestone bundle. |

Errored and aborted runs are hard exits: the guard spends no gate time and no
continuations on them.

### `defects` — corrections become permanent checks

Consumed by `pi-config/extensions/defect-registry.ts`. The project records
every defect worth encoding in a registry file — an id, a short summary, and
the check command that catches it. The harness supplies the workflow, never
the test content:

- **Read on entry:** on the first run of a session the registry entries are
  injected into the conversation (the known defect classes and their
  permanent checks), with the instruction to encode any defect fixed during
  the session the same way.
- **Enforced at completion:** every registry check runs at the settle
  boundary; a red check is a completion violation, so an encoded defect check
  can never silently rot. All entries run (not just the first), so the agent
  sees every red check at once.

The registry file is a JSON array of `{ id, summary?, check, found? }` objects.
A missing file is fine (nothing encoded yet); a malformed registry (not an
array, or an entry without `id`/`check`) disables the mechanism rather than
half-enforcing it.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `registry` | string | — (required) | Workspace-relative path to the JSON defect registry. |
| `timeoutSeconds` | number | `300` | Per-check hang-killer; a timeout counts as a violation. |
| `maxInjectEntries` | number | `10` | Cap on registry entries injected on entry; the rest are summarized. |
| `maxContinuations` | number | `2` | Bounded continuations on a red check; after the limit the harness stops and flags. |
| `flagPath` | string | `.harness/defects-flagged.json` | Where the exhausted-budget flag is written. |

### `tests` — deterministic-test enforcement

Consumed by `pi-config/extensions/test-determinism.ts` (in-run feedback) and
`scripts/check-test-determinism.py` (standalone checker, also runnable as a
shell gate — list it under `completion.gates` to enforce at the completion
boundary). The rule is "deterministic or it does not count": timing-based
waits in the test suite are rejected, and the project's declared synchronization
primitive is named as the required alternative.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `include` | string[] | `**/*.test.*`, `**/*.spec.*` | Globs selecting the test suite the check scans (and the edits that trigger in-run feedback). `node_modules`/`.git` are never scanned. |
| `forbidden` | {pattern, message}[] | — (required) | Line-oriented regexes; each match is a violation reported as `file:line: message`. |
| `syncPrimitive` | string | none | Name/description of the project's declared synchronization primitive; appended to every violation message. |
| `command` | string | — | Shell command the in-run feedback runs after test edits (the checker, or the project's own equivalent). Absent disables in-run feedback only. |
| `timeoutSeconds` | number | `60` | Hang-killer for one checker run. |
| `maxViolations` | number | `20` | Cap on violation lines appended to a tool result. |
| `logPath` | string | `.harness/test-determinism.log` | Workspace-relative path for the latest checker output. |

The checker prints one `file:line: message` line per violation and nothing
when clean, so its output diffs cleanly across runs; exit code is 1 on any
violation, 0 when clean or disabled.

### `garden` — rot telemetry

Consumed by `pi-config/extensions/garden-report.ts`. At the settle boundary
the harness builds a rot report and writes it to `logPath`; `run-bench.sh`
copies it into the milestone bundle (`garden.json`). The report has three
sources, each independently configurable:

- **churn** — what the session changed: `git diff --numstat` from the commit
  captured at session start, plus untracked files. Requires a git repository;
  skipped otherwise.
- **markers** — counts of the declared rot-marker words (word-boundary,
  case-sensitive) across the declared source globs. File selection is
  `git ls-files` filtered by `include`, or an fs scan when git is absent
  (`include` then required).
- **metrics** — the project's declared metric commands (dead code, unused
  exports, …). Each metric is `signal` (telemetry only) or `blocking` (a
  failure is a completion violation with the shared bounded-continuation
  flow). Start metrics as `signal`; promote to `blocking` once the signal is
  trusted.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `include` | string[] | none | Globs selecting the files markers scan. |
| `markers` | string[] | `TODO`, `FIXME`, `HACK` | Rot-marker words counted in scanned files. |
| `churn` | boolean | `true` | Whether to compute the git churn report. |
| `metrics` | {name, command, mode}[] | `[]` | Metric commands; `mode` is `signal` (default) or `blocking`. |
| `timeoutSeconds` | number | `120` | Hang-killer for one metric run. |
| `maxContinuations` | number | `2` | Continuation budget for blocking-metric violations. |
| `logPath` | string | `.harness/garden.json` | Workspace-relative report path. |
| `metricsLogDir` | string | `.harness/garden` | Full metric outputs live here (one file per metric). |
| `flagPath` | string | `.harness/garden-flagged.json` | Operator flag written when the blocking budget is exhausted. |

### `handoff` — state handoff across sessions

Consumed by `pi-config/extensions/state-handoff.ts`. The mechanism is
"require write on exit, require read on entry": on the first run of a session
the harness injects the artifact's content into the conversation (the model
never has to remember to read it), and at the settle boundary a missing,
empty, or stale artifact is a completion violation with a bounded continuation
budget and an operator flag once exhausted.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `path` | string | — (required) | Workspace-relative artifact path. The artifact's content is project-owned; the mechanism only checks presence, non-emptiness, and freshness (last written at or after session start, allowing filesystem timestamp granularity). |
| `maxChars` | number | `8000` | Cap on the artifact content injected on entry; longer content is clipped with a marker. |
| `maxContinuations` | number | `2` | Continuation budget before the run is flagged. |
| `flagPath` | string | `.harness/handoff-flagged.json` | Operator flag written when the budget is exhausted. |

### `probes` — objective per-milestone evidence

Consumed by `scripts/run-probes.sh`, which `run-bench.sh` runs after every
milestone session. Each declared probe command runs with the workspace as
cwd; the harness bundles its output instead of trusting the agent's
self-report. Probe commands receive `HARNESS_WORKSPACE` (workspace path) and
`HARNESS_PROBE_OUT` (the probe's pre-created artifact directory).

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `name` | string | — (required) | Probe identity; sanitized for use as a file name. |
| `command` | string | — (required) | Single-line shell command run via `bash -lc` in the workspace. |
| `timeoutSeconds` | number | `300` | Hang-killer; a timeout is recorded as a non-zero exit. |
| `artifacts` | string[] | none | Workspace-relative files/directories copied into the bundle (for probes that write outside `HARNESS_PROBE_OUT`). |

Bundle layout under the milestone directory: `evidence/probes.json` (name,
exit code, duration per probe), `evidence/logs/<name>.log` (combined output),
`evidence/artifacts/<name>/` (probe output + declared artifacts). No probes
declared → the mechanism disables itself.

### `.harness/` workspace directory

Harness mechanisms keep runtime state (check logs, flags) under
`.harness/` in the workspace. Projects gitignore it (the starter template
does); it is never part of the delivered artifact.