# Run evidence artifacts

Raw benchmark evidence is distributed as **GitHub Release assets**, not as
large files in the Git repository. The Git tree retains the harness, app source,
run metadata, summaries, grades, and gallery screenshots needed to build the
play gallery.

## Bundle contents

`scripts/package_run_artifacts.py` packages one or more run directories. By
default it includes:

- `meta.json` and `models.sanitized.json`
- `sessions/`, `milestones/`, and `eval/`
- `history.bundle` and `git-log.txt` when present

Pass `--include-app` to add app source for a self-contained offline bundle.
Dependencies, build output, `.git` directories, symlinks, and likely secret
files are excluded. The packager refuses likely secret files rather than
silently uploading them; reviewers must still inspect transcripts and logs for
secrets before publication.

Each run produces:

- `<run-id>-evidence.tar.gz`
- `<run-id>-evidence.tar.gz.sha256`
- an entry in `manifest.json` with the source, file count, size, and SHA-256

Archives are deterministic: repeated packaging of the same input produces the
same checksum.

## Package locally

```bash
python3 scripts/package_run_artifacts.py \
  --run runs/<run-id> \
  --output-dir artifacts/dist
```

Use a new output directory for each publication batch. Existing outputs are
not overwritten unless `--force` is explicitly supplied. For large local
exports, choose a writable cache directory rather than a small temporary
filesystem.

Verify an archive before uploading:

```bash
cd artifacts/dist
sha256sum -c <run-id>-evidence.tar.gz.sha256
tar -tzf <run-id>-evidence.tar.gz | less
```

## Publish to an existing release

Create or select the release tag through the normal maintainer process first.
The publishing tools deliberately do not create, move, or retag releases.

```bash
scripts/publish_run_artifacts.sh \
  --run runs/<run-id> \
  --release <existing-tag> \
  --output-dir artifacts/dist
```

The script uses GitHub CLI authentication and uploads both the archive and its
checksum. It refuses to overwrite an existing asset; use the GitHub release UI
only after reviewing a deliberate replacement.

The same operation is available through **Actions → Publish run evidence to a
GitHub release → Run workflow**. Supply the run path and an existing release
tag. The workflow has `contents: write` permission and uses `GITHUB_TOKEN`;
it does not publish automatically on every run.

## Repository policy

The following raw evidence paths are ignored so future `git add` operations do
not accidentally check them in:

- `runs/*/sessions/`, `runs/*/milestones/`, and `runs/*/eval/logs/`
- `runs/*/history.bundle` and `runs/*/git-log.txt`
- the equivalent `benchmarks/**/runs/*/` paths
- `artifacts/dist/`

Keep `meta.json`, `eval/summary.json`, `eval/grade.json`, `eval/grade.md`, and
`eval/screenshots/` in Git when they are needed by the gallery or grading
workflow. See [RUN-ANATOMY.md](RUN-ANATOMY.md) and
[RUNNING.md](RUNNING.md) for the run lifecycle.
