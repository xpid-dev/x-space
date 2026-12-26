# Milestone 6 handoff — Autonomous AI Opponents & Save Migration (remediated R2)

## What shipped (2402d1d + REV-1/REV-10 cleanup)
- **Pure engine AI** (`src/lib/engine/ai.ts`, ~460 lines): `decideAiAction(state, seat, memory)` — the single decision tree over canonical engine transitions: fresh-turn roll → card dismiss → Black Hole escape → `decideLanding` shared resolution → buy/upgrade → hostile takeover → paid (settle once) → liquidation. Memory (`freshAiMemory`/`anchorAiMemory`/`isAnchored`) tracks the move; declines recorded per-move (`buyDeclined`/`upgradeSkipped`/`takeoverDeclined`/`rentPaid`). `applyAiAction` (pure) + `settleAiTurn` (96-iteration diagnostic guard, `guardTripped`). Zero Svelte/DOM/RNG; purity pinned.
- **View controller** (`ai-controller.svelte.ts`): self-scheduling loop — one action per tick, read state only inside async timer callbacks; per-turn action cap (96) bails a runaway turn; `payFuel()` store transition now returns boolean. `payFuel()` + `sellAllUpgradesAt`/`mortgage`/`bankrupt` rejections end the turn explicitly (never a stale re-decision). Teardown on reset/unmount.
- **+page.svelte seam**: the `$effect` reads `(phase, activeSeatKind)` only — no state reads inside the loop's entry points, so the effect never re-runs mid-turn. Starts the loop once per match; every tick self-schedules.
- **AI Speed** (store + pure lib + toggle): persisted `space-monopoly:ai-speed` (Normal/Fast); reduced-motion forces instant steps.
- **Save v2** (`save.ts`): top-level `seats` (strict shape+count); v1 payloads validate via shared meta + explicit `saveVersion === 1` then migrate losslessly. Corrupt v2 never falls through.
- **Store** (`game.svelte.ts`): `GameSetup` gains `seats`; `activeSeatKind` $state; v2 persist + restore; `reset()` clears seats.
- **Setup / Help screens**: per-seat Human/AI Pilot toggle + profile selector; AI Pilots section (seats/profiles, AI Speed, engine parity).
- **Sim** (`simulate.ts`): optional `seats` — AI via `settleAiTurn(96)`; `guardTripped` → `stall`.

## Gotchas
- Engine purity: no Svelte/DOM/RNG in `engine/`; migration stays version-anchored; ratchet ceilings (max-file-loc 474; ts-escapes ≤0; lint-warnings 0).
- **REV-9 (black-hole):** a trapped, unaffordable (< FUEL_COST=150) AI with no Escape Thrusters on the 3rd+ trapped turn must `endTurn` (mirrors human End-turn bail-out) — rolling is unbounded (no controller cap; the engine never auto-frees an unaffordable player). 1st/2nd trapped turns still roll for doubles escape. `decideAiAction` = endTurn; `settleAiTurn` never trips the guard here. Grows to `rev-9` permanent check in defects.json.
- AI never opens dialogs, never double-settles rent (`rentPaid`), never `endTurn` after an engine-advanced bankruptcy (REV-1). A write transition the engine rejects ends the turn (same bail-out a human takes) instead of a stale re-decision looping forever.
- Controller pacing is a UX contract: 850ms/tick; reduced-motion = instant; never fake in tests with wall-clock timers (e2e uses reduced-motion emulation; the loop is covered by unit tests with fake timers).
- **REV-10 (this session):** the pre-fix controller had the +page $effect read transitively through the loop's synchronous start(), re-arming on every commit — the memory reset and the seat re-rolled forever. New invariant: the loop's only trigger is the once-per-match effect with phase/active-seat deps; never read store state synchronously from the controller.

## Test / verification seams
- Vitest: 286 tests (24 files) — ai.test.ts (28) + ai-blackhole-escape.test.ts (5 + 1) + ai-test-helpers.ts + save.test.ts (v2 + migration) + ai-speed.test.ts + simulate.test.ts (+6 AI sims) + **ai-controller.test.ts** (3: all-AI match reaches a winner — the REV-10 regression; human-seat no-op; hand-off stops the loop). Fake timers; no real clocks.
- E2E: ai.spec.ts (6 tests) gains **all-AI match completes — turn boundaries and a winner** (HUD flips to seat 2, victory dialog appears) and the mixed test asserts the HUD hands back to the human — both fail on the pre-fix code.
- `npm run verify` bare — gates pass.

## Next session (M7+)
- Re-check RFC for M7; keep v2 save + controller patterns; arch/ratchet gates before commit; `(phase, activeSeatKind)` → `aiController.start()` in `+page.svelte` is the seam — keep it sync-read-free.
