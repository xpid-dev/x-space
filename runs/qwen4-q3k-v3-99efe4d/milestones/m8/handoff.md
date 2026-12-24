# Handoff — Milestone 8 (Architectural Hardening, Refactor & Polish)

## Module layout (post-M8)
- **Engine (pure):** `game.ts` (lifecycle/turn/`currentPlayer`, ~414); economic actions extracted to `actions.ts` (buy/pass/rent/upgrade/mortgage/settle/bankruptcy/takeover); `events.ts` holds `GameEvent`+`TransitionResult`. One-way dep `actions.ts`→`game.ts`. Importers of those types (auction/cards/trade/turn/log) now read `$lib/engine/events`, not `types.ts`.
- **Stores:** `game.svelte.ts` (447) = `$state` + lifecycle + gate getters + thin verb delegators. Action verbs → `game-verbs.svelte.ts` (free fns over `GameStore`, import only `type GameStore` → acyclic); pure predicates → `game-gates.ts`; `TestSeams` class → `game-seams.ts` (per-stream dice/cards/setup so `?dice=` can't perturb `?cards=`); `MoveRecord/PendingPrompt/Handoff` → `game-types.ts` (re-exported by the store). `negotiation.svelte.ts` unchanged.
- **Persistence:** facade `persistence.ts` (134) re-exports the full v3 surface; split into `persistence-schema.ts` / `persistence-validate.ts` / `persistence-migrate.ts`. Zero API churn — consumers still import from `$lib/stores/persistence`.
- **Tests:** shared `engine/sim-harness.ts` (playMatch/runBatch/telemetry/replay-digest) extracted from `ai-simulation.test.ts`; `stress.test.ts` adds 128 seeded matches (standard/fast-pace/4P/mixed + replay).

## Invariants & gotchas
- E2E seams unchanged: `start/rematch/resume/quit`, `commit`, `playSfx`, `pushLog`, `?dice=`, `?cards=`, `?setup=`. Engine stays pure; no rule or save-schema (v3) changes.
- `GameEvent`/`TransitionResult` live in `engine/events.ts`; `MoveRecord` etc. in `game-types.ts`. `game-verbs.svelte.ts` must import only the `GameStore` *type* to stay acyclic.
- Ratchet: zeros locked (ts-escapes/rot-markers/lint-warnings = 0); max-file-loc 776 = out-of-scope `app.css`. All production modules ≤450; CSS + test files are outside the §1 decomposition scope.
- Rebuild before E2E (stale preview manifest); restart `vite preview` if reused. Run `npm run check`/`lint` bare (pipefail masks exit codes).

## Verification
- vitest **300** (20 files): +stress (telemetry proves auction+trade paths, replay digest) +mid-auction/mid-trade v3 reload migration. Playwright **160** (2 projects) incl. mid-auction/mid-trade reload resume + all 15 `defects.json` guards. `npm run verify`: all gates pass (check/lint/test/build/e2e/screenshot). Screenshots clean at desktop/tablet/mobile; Setup touch floor met (`.setup-name` renders 44px via the `cockpit.css` override of the `economy.css` base).

## Next session
- M8 complete; no gameplay/a11y/teardown regressions found. Optional polish: split `app.css`/`economy.css`/`cockpit.css` + the largest test files toward the ≤450 soft goal (out of §1 scope; the ratchet already passes at 776).