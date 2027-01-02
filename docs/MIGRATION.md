# One-time evidence history migration

This repository underwent a one-time history rewrite to move raw benchmark
evidence out of Git and into downloadable release assets.

## Migration record

- Pre-migration remote `main`: `1904623c4bd13ef9f3de5f82670cfc9b6a90eec1`
- Tooling checkpoint before the rewrite: `281dd7a0ccedf4f0982ee69a94f1f5d391bd37b5`
- Rewritten base used for validation: `150b9650bf7e4f1c360e34e4dd6976a9c5c39408`
- Removed paths: run `sessions/`, `milestones/`, `eval/logs/`, `history.bundle`,
  and `git-log.txt`, including the equivalent benchmark run paths
- Preserved in Git: harness/source, app source, run metadata, summaries, grades,
  and gallery screenshots
- Exported for release publication: 81 evidence archives with checksums and a
  manifest; publication is a separate maintainer operation

The pre-migration mirror and bundle are maintainer backups, not public refs.
Do not push local `refs/backups/*` refs. Keep those backups until the release
assets and rewritten remote refs have been verified.

## Provenance and restoration

Commit IDs changed during the rewrite. Legacy `harnessCommit`, `imageRevision`,
and `worktreeCommit` values refer to the pre-migration history and do not resolve
in the rewritten repository. Existing container image tags remain immutable;
their revision labels identify the old images, not the rewritten commits.

Use the maintainer backup or a retained legacy archive to inspect legacy code,
and use the release bundles to inspect raw run evidence. Do not retag or
force-push a baseline tag to make an old run line up with new history.

For future runs, use [ARTIFACTS.md](ARTIFACTS.md) to package and publish evidence.
The manual publishing workflow requires an existing release tag and never creates
or moves tags automatically.
