# RFC Review — Milestone 1 (Skeptical, pre-implementation)

The RFC is overall well-aligned with `docs/2-milestone-poc.md`: correct corners (0/7/14/21), geometry-agnostic engine, correct warp payout semantics (7→21 no pay; 21→7 with +200), pure-engine seam, and a settled-state E2E strategy. `svelte.config.js` already reads `BASE_PATH`, so the deploy plan is consistent. Concerns below.

## Blocking Concerns

1. **No dice seam reachable from the built preview.** The E2E plan says "roll until scripted seed positions hit," but browser dice defaults to `Math.random` and the RFC only injects RNG in Vitest. `harness-policy.json` (`tests.syncPrimitive`) demands a "test seam (force outcomes, assert settled state)" and forbids blind sleeps. Design an outcome-forcing mechanism that exists in the production bundle (e.g. `?dice=` query param or a test-only dice override consumed by the store) and specify it in the RFC before building E2E.

2. **Escape-move destination effects are undefined.** When a trapped player escapes on doubles and moves, does the landing space apply wormhole warp / Black Hole trap? The RFC's "warp never chains" only guards 21→7. Pin down the rule (recommend: escape movement triggers normal landing effects except re-trap on 14) and cover it with unit tests — otherwise the engine and tests can disagree silently.

3. **Black Hole fuel economics are underspecified.** No fuel cost constant, no turn-order model (pay-then-roll vs roll-then-pay), and no statement of whether auto-pay on turn 3 also moves the player. Milestone 1 rules must be total functions; define `FUEL_COST` in `types.ts`/`game.ts` and test all three escape paths (doubles, manual pay, turn-3 auto) with exact credit assertions.

4. **`phase: "ended"` is dead state in Milestone 1.** No win condition exists yet. Either drop it (phase `"rolling"` only, or remove the field) or define the transition. Representable-but-unreachable states are a footgun for later milestones.

## Advisory Notes

- **Ratchet constraints:** `harness-policy.json` sets `initialMax: 0` for `: any` / `@ts-ignore`, TODO/FIXME markers, and lint warnings, and a 450-LOC soft cap per file. Plan `game.svelte.ts` (engine wrapper + animation orchestration) and `Board.svelte` to stay small; split Token/Tile geometry helpers early if needed.
- **Prerender safety:** `+layout.ts` has `prerender = true` with `ssr = false`. Keep `matchMedia('prefers-reduced-motion')` and any Web Animations usage inside `onMount`/`$effect` (client-only) so the static shell prerenders cleanly.
- **Animation timing in the store:** step-by-step animation may use timers in view code (allowed), but never in test code — the determinism gate scans `tests/**` and `src/**/*.test.ts` for `setTimeout`/`waitForTimeout`. Prefer Web Animations API `finished` promises for the settled seam (`data-settled`) rather than polling.
- **Single RNG injection point:** make `rng` the only nondeterminism source in `rollDiceAndMove`; a seeded PRNG in tests plus the E2E dice seam (item 1) should share one code path so behavior tested in Vitest matches the browser.
- **Smoke test:** `tests/e2e/smoke.spec.ts` only asserts body visibility and runs in both projects — it will pass trivially; consider extending it to assert the Setup screen is the first screen (spec §6: "no path that skips setup").
- **Deploy workflow:** confirm `build/version.json` is produced (via `scripts/write-version.mjs`, already in `npm run build`) and that the workflow builds with `BASE_PATH=/x-space` and runs `npm run build` (not `vite build` directly) so the version stamp survives.