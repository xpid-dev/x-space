# Versioning & Tagging a Benchmark Baseline

Every run is traceable back to the exact harness commit and container image
that produced it. For how to run a benchmark, see [RUNNING.md](RUNNING.md).

1. **Tag a baseline commit** whenever you finalize a benchmark version
   (matching [BENCH_VERSION](../BENCH_VERSION)):
   ```bash
   git tag -a bench/v1 -m "x-space benchmark harness v1"
   git push origin main --tags
   ```
2. **Automatic multi-arch GHCR publish:** Pushing `main` or a `bench/*` /
   `v*` tag triggers
   [.github/workflows/publish-bench-image.yml](../.github/workflows/publish-bench-image.yml),
   which builds `linux/amd64` and `linux/arm64` natively, merges them, and
   publishes:
   - `ghcr.io/xpid-dev/x-space:v1`
   - `ghcr.io/xpid-dev/x-space:v1-<short-sha>`
   - `ghcr.io/xpid-dev/x-space:latest`
   - OCI label `org.opencontainers.image.revision=<40-char HEAD SHA>`
3. **Bumping to a new benchmark version (e.g. `v2`):** When you change
   `Containerfile`, `starter/`, `docs/`, or `pi-config/` and want a new
   baseline:
   ```bash
   echo "v2" > BENCH_VERSION
   git add BENCH_VERSION && git commit -m "chore(bench): bump benchmark version to v2"
   git tag -a bench/v2 -m "x-space benchmark harness v2"
   git push origin main --tags
   ```
4. **Traceability on every run:** Running with `--name <slug> --strict` names
   the output `runs/<slug>-<BENCH_VERSION>-<short-sha>`, verifies
   `org.opencontainers.image.revision == HEAD`, and records `harnessCommit`,
   `imageRevision`, and `imageDigest` in both `meta.json` and
   `eval/grade.json`. To inspect the exact codebase any past run used, run
   `git checkout <harnessCommit>` (or `git checkout bench/v1`).
