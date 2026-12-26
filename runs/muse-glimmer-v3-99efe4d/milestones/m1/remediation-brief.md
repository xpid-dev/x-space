# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (tests) `tests/e2e/movement.spec.ts:1`: No Playwright test exercises board wrap-around (e.g. 26 -> 2) or the +200 Earth payout in the browser. Existing E2E moves only reach spaces 21/20 and assert positions, never a crossing of Space 0. The wrap-around rule is covered only by unit tests in game.test.ts, not by the E2E coverage Milestone 1 §6 and the acceptance criteria explicitly require ('loop the 28-space board ... verified with Playwright against the built preview'). — Evidence: grep for 26/wrap in tests/ returns nothing; movement.spec.ts tests cover movement to 5/3, wormholes 7->21 and 21->7, and Black Hole trap/escape, but no dice sequence drives a ship past Space 0 with an Earth-payout assertion. The ?dice= seam makes such a test straightforward.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
