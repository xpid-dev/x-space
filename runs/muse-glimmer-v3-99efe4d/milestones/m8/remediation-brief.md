# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (tests) `src/lib/engine/simHarness.ts:402`: playMatch hardcodes quickStart:false and turnLimit:false and exposes no modifier parameters, so no stress match ever runs with Fast-Pace Modifiers enabled. The match loop also only breaks on winnerId (last-standing) and assertFinished in simulation.test.ts asserts turnLimitDecided === false and rounds <= 120, so a Turn-Limit match would hit the MAX_ROLLS ceiling (endTurn becomes a no-op once turnLimitWinner is set) instead of terminating cleanly. Quick Start's free-property dealing in game.ts is likewise never exercised under stress. — Evidence: simHarness.ts:402 `modifiers: { quickStart: false, turnLimit: false, hostileTakeover }`; simulation.test.ts:6 `expect(outcome.turnLimitDecided).toBe(false)`; playMatch while-loop breaks only on winnerId(state) !== null. Milestone 8 deliverable 3 requires 100+ stress matches covering 'standard rules, Fast-Pace Modifiers, Orbital Auctions, and Asset Trading'.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
