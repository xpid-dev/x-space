# Anatomy of a Run

What `x-space` produces for each benchmark run, and how the evidence is
collected. For how to run a benchmark, see [RUNNING.md](RUNNING.md).

---

## Deterministic Evidence + Frontier-Model Grading

After Milestone 8 (or the configured final milestone), an evaluation container runs `check`, `lint`, `test`,
`build`, `test:e2e`, static code analysis, headless Playwright desktop, tablet
& mobile screenshots, and Pi transcript telemetry into `<run-dir>/eval/`.

Point a frontier grading harness (such as Antigravity) at `<run-dir>` with
[eval/RUBRIC.md](../eval/RUBRIC.md) to produce `eval/grade.json` and
`eval/grade.md`, or compare two runs head-to-head.

## Run Directory Structure

```text
runs/<model-name>-<bench-version>-<short-sha>/
├── meta.json               # Runtime, image tag + digest + OCI revision, harnessCommit (= image revision: the code that ran), worktreeCommit, model ID, timings
├── models.sanitized.json   # Redacted copy of models.json (exact sampling/context settings)
├── git-log.txt             # Commit history written by the model across Milestones 1–8
├── history.bundle          # Full git bundle of all commits & milestone tags
├── app/                    # Final SvelteKit SPA source tree (plain tracked files)
├── milestones/m1..m8/      # Per-milestone Pi logs, gate exit codes, diffstats, settle flag, handoff.md, rfc/review/qa artifacts, qa-probe/, ratchet.json, roles.json, boundary.log
├── sessions/m1..m8*.jsonl  # Full Pi transcripts (Builder + optional rfc/rfc-review/review/qa/fix role sessions)
└── eval/
    ├── summary.json        # Combined deterministic gate, gate-integrity, code-signal, browser & telemetry summary
    ├── code-metrics.json   # LOC, engine purity, Svelte 4 legacy checks, TS escapes, test counts, gateIntegrity diffs
    ├── telemetry.json      # Per-session & roleTotals (turns, tool calls, tokens), MCP usage, compactions, max gaps, gateFileTouches
    ├── playwright-probe.json
    ├── logs/               # Raw check/lint/test/build/e2e logs
    ├── screenshots/        # Desktop (1440×900), tablet (768×1024) & mobile (390×844) rendered captures
    ├── grade.json          # Produced by frontier grader (RUBRIC.md)
    └── grade.md            # Produced by frontier grader (RUBRIC.md)
```

The complete run directory is the unit of evidence. Raw transcripts, milestone
logs, evaluation logs, and Git history bundles are packaged into GitHub Release
assets for download and offline review; app source, metadata, summaries, grades,
and gallery screenshots remain in Git for the play gallery. See
[ARTIFACTS.md](ARTIFACTS.md) for packaging and publication.
