# Versioning & Tagging a Benchmark Baseline

Every run is traceable back to the exact harness commit and container image
that produced it. For how to run a benchmark, see [RUNNING.md](RUNNING.md).

1. **Tag a baseline commit** whenever you finalize a benchmark version
   (matching [BENCH_VERSION](../BENCH_VERSION), currently `v2`):
   ```bash
   git tag -a bench/v2 -m "x-space benchmark harness v2"
   git push origin main --tags
   ```
2. **Automatic multi-arch GHCR publish:** Pushing `main` or a `bench/*` /
   `v*` tag triggers
   [.github/workflows/publish-bench-image.yml](../.github/workflows/publish-bench-image.yml),
   which builds `linux/amd64` and `linux/arm64` natively, merges them, and
   publishes:
   - `ghcr.io/xpid-dev/x-space:v2`
   - `ghcr.io/xpid-dev/x-space:v2-<short-sha>`
   - `ghcr.io/xpid-dev/x-space:latest`
   - OCI label `org.opencontainers.image.revision=<40-char HEAD SHA>`
3. **Bumping to a new benchmark version (e.g. `v3`):** When you change
   `Containerfile`, `starter/`, `docs/`, or `pi-config/` and want a new
   baseline:
   ```bash
   echo "v3" > BENCH_VERSION
   git add BENCH_VERSION && git commit -m "chore(bench): bump benchmark version to v3"
   git tag -a bench/v3 -m "x-space benchmark harness v3"
   git push origin main --tags
   ```
4. **Traceability on every run:** Running with `--name <slug> --strict` names
   the output `runs/<slug>-<BENCH_VERSION>-<short-sha>`, verifies
   `org.opencontainers.image.revision == HEAD`, and records `harnessCommit`,
   `imageRevision`, and `imageDigest` in both `meta.json` and
   `eval/grade.json`. To inspect the exact codebase any past run used, run
   `git checkout <harnessCommit>` (or `git checkout bench/v1` / `bench/v2`).

## Baseline History
- **`bench/v1`:** Initial Space Monopoly benchmark harness and four baseline runs (`runs/*-v1-*`); deep analysis archived in [analysis/v1-runs-research.md](../analysis/v1-runs-research.md).
- **`bench/v2`:** Explicit Pi thinking budgets and overflow-safe compaction (`reserveTokens: 40960`), starter `npm run screenshot` helper, concise [DESIGN-BRIEF.md](DESIGN-BRIEF.md), clarified standard-match balance & E2E determinism standards, comment-safe static analyzer, unobstructed `03-board-*.png` captures, and Pi pinned to 1.10.0.
