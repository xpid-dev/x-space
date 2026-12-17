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

### `.harness/` workspace directory

Harness mechanisms keep runtime state (check logs, flags) under
`.harness/` in the workspace. Projects gitignore it (the starter template
does); it is never part of the delivered artifact.