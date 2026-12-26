# Milestone 4 handoff — Persistence, Polish & Audio (final)

## Architecture map
- Engine (`src/lib/engine/`): pure TS. `rng.ts` — `createSeededRng` (mulberry32, getState/restore) + `subStreamSeed`; `landing.ts` — shared `decideLanding`/`settleRent` (store, sim, UI agree); `rent-table.ts` — inspector view-model; `economy.ts` — late-round escalation (≤round 20 ×1.0, +25% every 2 rounds from 21, cap 8×); `simulate.ts` — deterministic M4 balance sim (2p/4p/3p seeds, buy/upgrade/rent+liquidate, no takeover, Escape Thrusters unused, `maxRounds=400` diagnostic only, fixed 2 defects round 2); `board.ts` unchanged; `types.ts` v3.
- Stores: `save.ts` — `SAVE_KEY="space-monopoly:game-save"`, schema 1, total shape validation (corrupt saves discarded); `game.svelte.ts` — all matches seeded (crypto fallback, `?seed=`/`?credits=` mount-only), `#persist()` clears save on winner, Resume/Abandon flow; `audio.svelte.ts` + `sfx.ts` — mute state + zero-asset Web Audio synthesis.
- Components: `property-inspector.svelte`, `dialogs/resume-dialog.svelte`, `mute-toggle.svelte`, `board/mover.ts` (WAAPI warp + rumble + credits SFX), `space-tile.svelte` (real `<button>` tiles on click, per-word fitted name tiers), `board.svelte` (inspector wiring + sfx), help screen (escalation bullet).
- Styles: radar grid on board; mobile names fit-per-space (≥5px fitted tiers, tag/hint/token reserve scoped); inspector sheet bottom-center mobile / right-docked desktop.

## Invariants & gotchas
- Engine purity: no Svelte/DOM/Math.random in engine; dice/cards/quickStart via seeded sub-streams; persistence via pure JSON-shape validation; no `:global()` in plain CSS; ratchet ts-escapes ≤0, rot-markers ≤0, max-file-loc ≤474, lint-warnings ≤0.
- `?seed=`/`?credits=` mount-only; on resume `#startingCredits` nulled; save beats fresh `?seed=`; winner → save cleared.
- Balance policy: hostile takeover OFF, Escape Thrusters unused, bankrupt order rent → liquidate → bankruptcy; stall = finding (0 stalls).

## Remediation — round 1 (QA-1, mobile tile fit)
- Mobile tiles (≤560px): names fit per-word at ≥5px tiers (`fit-sm/xs/xxs`), single-word tag shrinks, phantom reserve on tag/hint only for token-bearing tiles, Earth hint in flow, owner-chip top-left, corner glyph in flow. Known honest limitation: 12-char `Transmission` renders at 5.44px/5.12px (fitted).

## Test / verification seams
- Unit: 191 tests (15 files) — rng/landing/rent-table/economy/escalation/simulate/save + M2/M3 suites + arch tests. E2E: 64 tests (2 projects) — inspector, persistence, mute, mobile tile fit, movement/economics/m3.
- `npm run verify` bare: all gates pass (62 e2e passed, 2 mobile-only skipped on chromium).

## Remediation — round 2 (REV-1/REV-2, headless sim)
- REV-1: `settleTurn()` (exported in `simulate.ts`) settles the landing and consumes the turn exactly once — after liquidation → `declareBankruptcy` the engine already advanced `currentPlayerIndex`, so the loop's unconditional `endTurn` used to skip the next player for the whole match.
- REV-2: `liquidate()` step 3 tracks whether the rent payment succeeded; step 4 no longer re-derives `stillOwed` from the (stale) rent table and no longer declares bankruptcy after a successful pay.
- Tests: 3 crafted-state regressions in `simulate.test.ts` (REV-1/REV-2 + clean-rent advance-once), verified failing pre-fix. Balance pacing now: 2p mean 49.3/worst 87; 4p mean 79.0/worst 225 (longer — elimination/turn-skips now correct; stall 0).
- defects.json: `rev-5-sim-bankruptcy-skips-next-player` + `rev-6-sim-spurious-bankruptcy-after-rent-payment` (check = `npx vitest run src/lib/engine/simulate.test.ts`).

## Starting points for next session (M5+)
- Re-check RFC for M5; keep ratchet ceilings (max-file-loc 474, 0 escapes/rot-markers/lint-warnings); engine purity discipline; no deps without justification.
