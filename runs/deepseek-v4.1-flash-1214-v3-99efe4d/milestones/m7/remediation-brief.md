# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (tests) `tests/e2e/ai.spec.ts:283`: Playwright E2E only exercises the legacy v1→v3 migration fixture; there is no browser-level migration test for the concrete legacy v2 fixture, which is explicitly required by Milestone 7 Deliverable 4 and the persistence deliverable bullet. — Evidence: tests/fixtures/legacyV2Save.ts is only imported by src/lib/stores/persistenceMigration.test.ts; grep of tests/e2e shows no use of LEGACY_V2_SAVE/legacyV2Save. tests/e2e/ai.spec.ts::"legacy v1 save fixture migrates losslessly on reload and resaves as v3" only loads LEGACY_V1_SAVE. Spec: "Bump localStorage persistence to schema v3 with lossless v1 → v3 and v2 → v3 migrations, tested with concrete fixtures in Vitest and Playwright E2E" and "Migrate both v1 and v2 saves losslessly into v3 (verified with concrete fixtures in Vitest and Playwright E2E)".

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
